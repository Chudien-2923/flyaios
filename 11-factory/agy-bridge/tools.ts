// agy-bridge — đổi tool call của agy sang dạng `tool_call` OMP mà hook đang chờ (builder-boundary, rtk…), và ngược lại.
export type AgyToolCall = { name: string; args: Record<string, unknown> };
export type OmpToolEvent = { toolName: string; input: Record<string, unknown> };

/** agy tên công cụ → [tên OMP, ánh xạ trường agy → trường OMP]. Hỗ trợ cả schema agy CLI 1.5.14 (`read_file`, `write_file`, `edit_file`, `ask_question`) và alias cũ. */
const MAP: Record<string, [string, Record<string, string>]> = {
	run_command: ["bash", { CommandLine: "command", Cwd: "cwd" }],
	read_file: ["read", { Path: "path" }],
	view_file: ["read", { AbsolutePath: "path" }],
	write_file: ["write", { Path: "path", Content: "content" }],
	write_to_file: ["write", { TargetFile: "path", CodeContent: "content" }],
	edit_file: ["edit", { Path: "path" }],
	replace_file_content: ["edit", { TargetFile: "path" }],
	multi_replace_file_content: ["edit", { TargetFile: "path" }],
	ask_question: ["ask", { questions: "questions" }],
	grep_search: ["grep", { Query: "pattern", SearchPath: "path" }],
	find_by_name: ["find", { Pattern: "pattern", SearchDirectory: "path" }],
};

export function toOmpToolEvent(call: AgyToolCall): OmpToolEvent {
	const mapping = MAP[call.name];
	if (!mapping) return { toolName: call.name, input: { ...call.args } };
	const input: Record<string, unknown> = {};
	for (const [from, to] of Object.entries(mapping[1])) if (from in call.args) input[to] = call.args[from];
	return { toolName: mapping[0], input };
}

/** Hook OMP sửa `event.input.command` tại chỗ (rtk); chỉ lệnh bash được ghi ngược thành `overwrite` của agy. */
export function toAgyOverwrite(toolName: string, before: Record<string, unknown>, after: Record<string, unknown>): Record<string, unknown> | undefined {
	if (toolName !== "bash" || typeof after.command !== "string" || after.command === before.command) return undefined;
	return { CommandLine: after.command };
}

/** `/browser` của agy (sub-agent `browser`) hoặc tool MCP Chrome DevTools (trực tiếp hay qua `call_mcp_tool`): gắn vào Chrome thật, bị cấm ([[USER]]). */
export function isBrowserCall(call: AgyToolCall): boolean {
	if (call.name.includes("chrome-devtools")) return true;
	if (typeof call.args.ServerName === "string" && call.args.ServerName.includes("chrome-devtools")) return true;
	if (call.name !== "invoke_subagent") return false;
	if (call.args.TypeName === "browser") return true;
	if (!Array.isArray(call.args.Subagents)) return false;
	return call.args.Subagents.some(spec => spec && typeof spec === "object" && "TypeName" in spec && spec.TypeName === "browser");
}

/** Chỗ cài riêng của agy mà OMP không đọc: thư mục Skill/plugin, MCP của agy (kể cả `skills` CLI agent `antigravity`), và file bridge sinh lại mỗi lần sync. */
const AGY_ONLY_PATH =
	/\.gemini\/(?:antigravity-cli\/(?:skills|plugins)|antigravity\/skills|skills|config\/(?:skills|plugins|mcp_config\.json|skills\.json|plugins\.json))(?=[\/\s"']|$)|\.agents\/(?:(?:mcp_config|skills|plugins)\.json|plugins|omp-bridge)(?=[\/\s"']|$)/;
const PREFIX_WORDS: Record<string, true> = { env: true, sudo: true, command: true, exec: true, nohup: true, time: true };
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const SHELLS: Record<string, true> = { sh: true, bash: true, zsh: true };
const INTERPRETERS: Record<string, true> = { python: true, python3: true, node: true, bun: true, deno: true, perl: true, ruby: true };
const SCRIPT_WRITE = /write_text|write_bytes|writeFileSync|writeFile\(|appendFile|Bun\.write|\bopen\([^)]*,\s*['"][wax]|json\.dump\(|shutil\.|copyFile|copytree|symlink|mkdir|rename/;

/** Tách lệnh shell thành các mệnh đề (`;`, `&&`, `||`, `|`, `&`, xuống dòng) gồm token đã bỏ nháy; redirect ghi thành token `>` trước đích (`2>&1` bỏ qua). */
function shellClauses(command: string): string[][] {
	const clauses: string[][] = [];
	let tokens: string[] = [];
	let current = "";
	let started = false;
	let quote: string | undefined;
	const push = () => {
		if (started) tokens.push(current);
		current = "";
		started = false;
	};
	const end = () => {
		push();
		if (tokens.length) clauses.push(tokens);
		tokens = [];
	};
	for (let i = 0; i < command.length; i++) {
		const c = command[i];
		if (quote) {
			if (c === quote) quote = undefined;
			else if (c === "\\" && quote === '"' && i + 1 < command.length) current += command[++i];
			else current += c;
		} else if (c === "'" || c === '"') {
			quote = c;
			started = true;
		} else if (c === "\\" && i + 1 < command.length) {
			current += command[++i];
			started = true;
		} else if (c === ">" || (c === "&" && command[i + 1] === ">")) {
			if (c === "&") i++;
			else if (/^\d+$/.test(current)) (current = ""), (started = false);
			push();
			if (command[i + 1] === ">") i++;
			if (command[i + 1] === "&") {
				i++;
				while (/[\d-]/.test(command[i + 1] ?? "")) i++;
			} else tokens.push(">");
		} else if (";\n|&()".includes(c)) {
			end();
			if ((c === "|" || c === "&") && command[i + 1] === c) i++;
		} else if (/\s/.test(c)) push();
		else {
			current += c;
			started = true;
		}
	}
	end();
	return clauses;
}

const isFlag = (token: string) => token.startsWith("-");
const valueAfter = (args: string[], flags: string[]) => args.flatMap((arg, i) => (flags.includes(arg) && i + 1 < args.length ? [args[i + 1]] : []));

/** `skills add` của Skills CLI cài vào thư mục agy khi chọn agent `antigravity*`/`*`/`--all`, hoặc `-g` mà không chỉ định agent (CLI tự chọn agent đã phát hiện, gồm agy). */
function skillsAddTargetsAgy(words: string[]): boolean {
	const at = words.findIndex((word, i) => /^skills(@.*)?$/.test(word) && (words[i + 1] === "add" || words[i + 1] === "a"));
	if (at < 0) return false;
	const runner = words[0] ?? "";
	if (at > 0 && !["npx", "bunx", "pnpm", "yarn"].includes(runner)) return false;
	const rest = words.slice(at + 2);
	const agents: string[] = [];
	rest.forEach((arg, i) => {
		if (arg.startsWith("--agent=")) agents.push(...arg.slice(8).split(","));
		if (arg !== "-a" && arg !== "--agent") return;
		for (const value of rest.slice(i + 1)) {
			if (isFlag(value)) break;
			agents.push(...value.split(","));
		}
	});
	if (rest.includes("--all") || agents.some(agent => agent === "*" || agent.startsWith("antigravity"))) return true;
	return agents.length === 0 && (rest.includes("-g") || rest.includes("--global"));
}

const GIT_CLONE_VALUE_FLAGS = ["-b", "--branch", "--depth", "-o", "--origin", "--reference", "-c", "--config", "-j", "--jobs", "--template", "--separate-git-dir", "--shallow-since", "--shallow-exclude"];

/** Một mệnh đề shell có ghi vào chỗ cài riêng của agy không; đích tương đối tính theo `cwd` (theo dõi `cd` ở `commandInstallsToAgy`). */
function clauseInstallsToAgy(tokens: string[], cwd: string): boolean {
	const agyTarget = (path: string) => path !== "" && AGY_ONLY_PATH.test(/^[\/~$]/.test(path) || !cwd ? path : `${cwd}/${path}`);
	const words: string[] = [];
	for (let i = 0; i < tokens.length; i++) {
		if (tokens[i] !== ">") words.push(tokens[i]);
		else if (agyTarget(tokens[++i] ?? "")) return true;
	}
	let start = 0;
	while (start < words.length && (ASSIGNMENT.test(words[start]) || PREFIX_WORDS[words[start]])) start++;
	const command = (words[start] ?? "").split("/").at(-1) ?? "";
	const args = words.slice(start + 1);
	const positionals = args.filter(arg => !isFlag(arg));
	if (command === "agy") {
		if (args.includes("-h") || args.includes("--help")) return false;
		const [group, action] = positionals;
		return ((group === "plugin" || group === "plugins") && ["install", "import", "link"].includes(action)) || (group === "mcp" && action === "add");
	}
	if (skillsAddTargetsAgy([command, ...args])) return true;
	if (SHELLS[command]) {
		const script = valueAfter(args, args.filter(arg => /^-[a-z]*c$/.test(arg)))[0];
		return script !== undefined && commandInstallsToAgy(script, cwd);
	}
	if (INTERPRETERS[command]) {
		const script = valueAfter(args, ["-c", "-e", "--eval"])[0];
		return script !== undefined && AGY_ONLY_PATH.test(script) && SCRIPT_WRITE.test(script);
	}
	switch (command) {
		case "cp":
		case "mv":
		case "ln":
		case "rsync":
		case "install":
			return [...valueAfter(args, ["-t", "--target-directory"]), positionals.at(-1) ?? ""].some(agyTarget);
		case "git": {
			const at = args.indexOf("clone");
			if (at < 0) return false;
			const repoCwd = valueAfter(args.slice(0, at), ["-C"])[0];
			const rest = args.slice(at + 1);
			const cloneArgs = rest.filter((arg, i) => !isFlag(arg) && !GIT_CLONE_VALUE_FLAGS.includes(rest[i - 1] ?? ""));
			const [url = "", dest = url.replace(/\/+$/, "").split("/").at(-1)?.replace(/\.git$/, "") ?? ""] = cloneArgs;
			return agyTarget(repoCwd && !/^[\/~$]/.test(dest) ? `${repoCwd}/${dest}` : dest);
		}
		case "unzip": {
			const dirs = valueAfter(args, ["-d"]);
			if (dirs.length) return dirs.some(agyTarget);
			return !args.some(arg => /^-[ltvZ]/.test(arg)) && agyTarget(".");
		}
		case "tar": {
			const dirs = valueAfter(args, ["-C", "--directory"]);
			if (dirs.length) return dirs.some(agyTarget);
			const extract = args.some(arg => arg === "--extract" || /^-[a-zA-Z]*x/.test(arg)) || /^[a-zA-Z]*x[a-zA-Z]*$/.test(args[0] ?? "");
			return extract && agyTarget(".");
		}
		case "sed":
			return args.some(arg => arg === "--in-place" || /^-[a-zA-Z]*i/.test(arg)) && positionals.some(agyTarget);
		case "tee":
		case "touch":
		case "mkdir":
			return positionals.some(agyTarget);
		case "curl":
			return valueAfter(args, ["-o", "--output"]).some(agyTarget) || ((args.includes("-O") || args.includes("--remote-name")) && agyTarget("."));
		case "wget": {
			const outputs = valueAfter(args, ["-O", "--output-document", "-P", "--directory-prefix"]);
			return outputs.length ? outputs.some(agyTarget) : agyTarget(".");
		}
		default:
			return false;
	}
}

/** Duyệt các mệnh đề theo thứ tự, cập nhật `cwd` khi gặp `cd`, để `cd <thư mục agy> && git clone …` cũng bị nhận ra. */
function commandInstallsToAgy(command: string, initialCwd: string): boolean {
	let cwd = initialCwd;
	return shellClauses(command).some(tokens => {
		if (tokens[0] !== "cd") return clauseInstallsToAgy(tokens, cwd);
		const dir = tokens[1] ?? "~";
		cwd = /^[\/~$]/.test(dir) || !cwd ? dir : `${cwd}/${dir}`;
		return false;
	});
}

/** Cài Skill/plugin/MCP theo kiểu riêng của agy: OMP không thấy, phá nguyên tắc OMP là nguồn duy nhất. Đọc, xem trợ giúp, gỡ/tắt vẫn cho phép. */
export function isAgyInstall(call: AgyToolCall): boolean {
	const event = toOmpToolEvent(call);
	if (event.toolName === "write" || event.toolName === "edit") return typeof event.input.path === "string" && AGY_ONLY_PATH.test(event.input.path);
	if (event.toolName !== "bash" || typeof event.input.command !== "string") return false;
	return commandInstallsToAgy(event.input.command, typeof event.input.cwd === "string" ? event.input.cwd : "");
}
