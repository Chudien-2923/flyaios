// agy-sync — sinh cấu hình Antigravity CLI từ cấu hình OMP (OMP là nguồn duy nhất; file sinh ra không sửa tay).
// Repo: `.agents/skills.json` (Skill custom, `.omp/skills`, Skill plugin đang bật, Skill lệnh của hook) và
// `.agents/mcp_config.json`; file sinh ghi vào `info/exclude` của Git, không commit. Toàn cục: `~/.gemini/config/skills.json`,
// server MCP do bridge quản lý trong `~/.gemini/config/mcp_config.json`, hook bridge trong `~/.gemini/config/hooks.json`.
// Dùng: bun 11-factory/agy-bridge/sync.ts --repo <path> | --all | --install
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { discoverModules, enabledPluginRoots, loadRegistry, pluginManifestPaths } from "./loader";
import { createCtx, emit, newOutbox } from "./runtime";

export type SyncEnv = { home: string; stateDir: string };
export type SyncResult = { changed: boolean; written: string[] };

const GENERATED = [".agents/skills.json", ".agents/mcp_config.json", ".agents/omp-bridge/"];

function readJson(path: string): unknown {
	try {
		return JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return undefined;
	}
}

/** Ghi khi nội dung khác; trả `true` nếu đã ghi. */
function writeIfChanged(path: string, content: string): boolean {
	if (existsSync(path) && readFileSync(path, "utf8") === content) return false;
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, content);
	return true;
}

const isDir = (path: string) => existsSync(path) && lstatSync(realpathSync(path)).isDirectory();

/** Thư mục Skill của plugin: `omp|pi.skills` trong package.json → `skills` của `.claude-plugin/plugin.json` → `skills/`. */
export function pluginSkillDirs(root: string): string[] {
	const fromPackage = pluginManifestPaths(root, "skills");
	if (fromPackage.length) return fromPackage.filter(isDir);
	const claude = readJson(join(root, ".claude-plugin", "plugin.json"));
	const declared = claude && typeof claude === "object" && "skills" in claude ? claude.skills : undefined;
	const list = typeof declared === "string" ? [declared] : Array.isArray(declared) ? declared.filter(item => typeof item === "string") : [];
	if (list.length) return list.map(entry => resolve(root, entry)).filter(isDir);
	return isDir(join(root, "skills")) ? [join(root, "skills")] : [];
}

function customDirectories(root: string): string[] {
	const file = join(root, ".omp", "config.yml");
	if (!existsSync(file)) return [];
	try {
		const config = Bun.YAML.parse(readFileSync(file, "utf8"));
		const skills = config && typeof config === "object" && "skills" in config ? config.skills : undefined;
		const dirs = skills && typeof skills === "object" && "customDirectories" in skills ? skills.customDirectories : undefined;
		return Array.isArray(dirs) ? dirs.filter(dir => typeof dir === "string").map(dir => resolve(root, dir)) : [];
	} catch {
		return [];
	}
}

async function commandsOf(paths: string[], cwd: string): Promise<Map<string, string>> {
	const outbox = newOutbox();
	const { registry } = await loadRegistry(paths, () => outbox);
	const ctx = createCtx({ cwd, main: true, sessionId: "agy-sync", sessionFile: "", branch: [], outbox: () => outbox });
	await emit(registry, "session_start", {}, ctx, 5_000);
	return new Map([...registry.commands].map(([name, command]) => [name, command.description ?? ""]));
}

function commandSkill(name: string, description: string): string {
	return [
		"---",
		`name: ${name}`,
		`description: ${JSON.stringify(description || `Lệnh /${name} của hook OMP`)}`,
		"---",
		"",
		`Lệnh \`/${name}\` do hook hệ thống OMP xử lý qua agy-bridge. Làm theo phần hệ thống chèn kèm lượt này (tin nhắn người dùng hoặc nội dung hook); không tự diễn giải lệnh khi không có phần chèn đó.`,
		"",
	].join("\n");
}

/** Mỗi lệnh hook toàn cục (`/chot`, `/learn`…) thành một Skill để agy nhận `/<lệnh>`; bridge chạy handler gốc. */
function writeCommandSkills(dir: string, commands: Map<string, string>): boolean {
	let changed = false;
	if (existsSync(dir))
		for (const name of readdirSync(dir))
			if (!commands.has(name)) {
				rmSync(join(dir, name), { recursive: true, force: true });
				changed = true;
			}
	for (const [name, description] of commands) changed = writeIfChanged(join(dir, name, "SKILL.md"), commandSkill(name, description)) || changed;
	return changed;
}

/** Skill con (thư mục có `SKILL.md`) của một thư mục Skill, theo tên thư mục. */
function skillChildren(dir: string): Map<string, string> {
	const out = new Map<string, string>();
	if (!isDir(dir)) return out;
	for (const name of readdirSync(dir)) if (!name.startsWith(".") && existsSync(join(dir, name, "SKILL.md"))) out.set(name, join(dir, name));
	return out;
}

/** Dấu thay đổi của cây file (đường dẫn, kích thước, mtime) — không đọc nội dung. */
function treeStamp(dir: string): string {
	const parts: string[] = [];
	for (const entry of readdirSync(dir, { recursive: true, encoding: "utf8" }).sort()) {
		const stat = lstatSync(join(dir, entry));
		if (stat.isFile()) parts.push(`${entry}:${stat.size}:${stat.mtimeMs}`);
	}
	return createHash("sha1").update(parts.join("\n")).digest("hex");
}

type MirrorSource = { kind: "dir"; path: string } | { kind: "command"; description: string };

/**
 * agy chỉ nạp Skill nằm thật trong workspace (manifest trỏ ra ngoài hoặc symlink bị bỏ: "escapes workspace root").
 * Skill ngoài repo (plugin, lệnh hook) được sinh thành bản sao trong `.agents/omp-bridge/skills/` (clone APFS),
 * tự làm mới khi nguồn đổi. Nguồn vẫn là OMP; bản sao không commit, không sửa tay.
 */
function mirrorSkills(mirrorDir: string, sources: Map<string, MirrorSource>): boolean {
	const stampsFile = join(mirrorDir, "..", "sources.json");
	const previous = readJson(stampsFile);
	const stamps: Record<string, string> = previous && typeof previous === "object" ? { ...(previous as Record<string, string>) } : {};
	let changed = false;
	if (existsSync(mirrorDir))
		for (const name of readdirSync(mirrorDir))
			if (!sources.has(name)) {
				rmSync(join(mirrorDir, name), { recursive: true, force: true });
				delete stamps[name];
				changed = true;
			}
	for (const [name, source] of sources) {
		const stamp = source.kind === "dir" ? `${source.path}|${treeStamp(source.path)}` : `command|${source.description}`;
		if (stamps[name] === stamp && existsSync(join(mirrorDir, name, "SKILL.md"))) continue;
		const target = join(mirrorDir, name);
		rmSync(target, { recursive: true, force: true });
		mkdirSync(mirrorDir, { recursive: true });
		if (source.kind === "command") writeIfChanged(join(target, "SKILL.md"), commandSkill(name, source.description));
		else if (Bun.spawnSync(["cp", "-Rc", source.path, target]).exitCode !== 0) {
			rmSync(target, { recursive: true, force: true });
			Bun.spawnSync(["cp", "-R", source.path, target]);
		}
		stamps[name] = stamp;
		changed = true;
	}
	if (changed) writeIfChanged(stampsFile, `${JSON.stringify(stamps, null, 2)}\n`);
	return changed;
}

function globalModules(home: string): string[] {
	// Thư mục cwd giả không có `.omp`: chỉ còn extension/hook toàn cục.
	return discoverModules(join(home, ".omp", "agent", "__no_project__"), home);
}

function excludeGenerated(root: string): void {
	const result = Bun.spawnSync(["git", "-C", root, "rev-parse", "--git-common-dir", "--show-toplevel"]);
	if (result.exitCode !== 0) return;
	const [commonDir, topLevel] = result.stdout.toString().trim().split("\n");
	if (!commonDir) return;
	const realRoot = realpathSync(root);
	const realTop = topLevel && existsSync(topLevel) ? realpathSync(topLevel) : realRoot;
	const prefix = realTop !== realRoot && realRoot.startsWith(`${realTop}/`) ? `${realRoot.slice(realTop.length + 1)}/` : "";
	const entries = GENERATED.map(item => `${prefix}${item}`);
	const file = join(resolve(root, commonDir), "info", "exclude");
	const current = existsSync(file) ? readFileSync(file, "utf8") : "";
	const lines = current.split("\n");
	const missing = entries.filter(line => !lines.includes(line));
	if (!missing.length) return;
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, `${current}${current && !current.endsWith("\n") ? "\n" : ""}# agy-bridge (sinh từ cấu hình OMP)\n${missing.join("\n")}\n`);
}

export async function syncRepo(rawRoot: string, env: SyncEnv): Promise<SyncResult> {
	const root = resolve(rawRoot);
	if (!existsSync(join(root, ".omp"))) return { changed: false, written: [] };
	const written: string[] = [];
	const inside = (path: string) => path === root || path.startsWith(`${root}/`);
	const mirrorDir = join(root, ".agents", "omp-bridge", "skills");

	// Thứ tự ưu tiên OMP: Skill của repo (native/custom/agents) thắng Skill plugin cùng tên.
	const repoDirs = [join(root, ".omp", "skills"), ...customDirectories(root)].filter(isDir);
	const taken = new Set([...repoDirs, join(root, ".agents", "skills")].flatMap(dir => [...skillChildren(dir).keys()]));
	const sources = new Map<string, MirrorSource>();
	for (const dir of repoDirs.filter(dir => !inside(dir))) for (const [name, path] of skillChildren(dir)) sources.set(name, { kind: "dir", path });
	for (const dir of enabledPluginRoots(join(root, ".omp", "plugins")).flatMap(pluginSkillDirs))
		for (const [name, path] of skillChildren(dir)) if (!taken.has(name) && !sources.has(name)) sources.set(name, { kind: "dir", path });
	const globalSet = new Set(globalModules(env.home));
	const repoModules = discoverModules(root, env.home).filter(path => !globalSet.has(path));
	for (const [name, description] of await commandsOf(repoModules, root))
		if (!taken.has(name)) sources.set(name, { kind: "command", description });
	if (mirrorSkills(mirrorDir, sources)) written.push(mirrorDir);

	const entries = [...repoDirs.filter(inside), ...(sources.size ? [mirrorDir] : [])];
	const skillsFile = join(root, ".agents", "skills.json");
	if (entries.length) {
		if (writeIfChanged(skillsFile, `${JSON.stringify({ entries: [...new Set(entries)].map(path => ({ path })) }, null, 2)}\n`)) written.push(skillsFile);
	} else if (existsSync(skillsFile)) {
		rmSync(skillsFile, { force: true });
		written.push(skillsFile);
	}
	if (syncRepoMcp(root)) written.push(join(root, ".agents", "mcp_config.json"));
	// Luôn kiểm: repo sync từ bản cũ có thể thiếu dòng exclude mới (vd `.agents/omp-bridge/`).
	excludeGenerated(root);
	return { changed: written.length > 0, written };
}

type OmpServer = Record<string, unknown>;
type AgyServer = Record<string, unknown>;

/** Server OMP → schema agy: `http` → `serverUrl`; `sse` (agy không hỗ trợ) → cầu stdio `mcp-remote`; tắt → `disabled`. */
export function convertMcp(config: unknown, disabledNames: string[]): Record<string, AgyServer> {
	const servers = config && typeof config === "object" && "mcpServers" in config && config.mcpServers && typeof config.mcpServers === "object" ? config.mcpServers : {};
	const out: Record<string, AgyServer> = {};
	for (const [name, raw] of Object.entries(servers as Record<string, OmpServer>)) {
		if (!raw || typeof raw !== "object") continue;
		const server: AgyServer = {};
		if (raw.type === "sse" && typeof raw.url === "string") {
			const headerArgs =
				raw.headers && typeof raw.headers === "object"
					? Object.entries(raw.headers as Record<string, unknown>).flatMap(([k, v]) => ["--header", `${k}: ${String(v)}`])
					: [];
			Object.assign(server, { command: "npx", args: ["-y", "mcp-remote", raw.url, ...headerArgs] });
		} else if (typeof raw.url === "string") {
			server.serverUrl = raw.url;
			if (raw.headers && typeof raw.headers === "object") server.headers = raw.headers;
		} else if (typeof raw.command === "string") {
			server.command = raw.command;
			for (const key of ["args", "env", "cwd"]) if (raw[key] !== undefined) server[key] = raw[key];
		} else continue;
		const oauth = raw.oauth && typeof raw.oauth === "object" ? (raw.oauth as Record<string, unknown>) : undefined;
		if (oauth && typeof oauth.clientId === "string") server.oauth = { clientId: oauth.clientId, ...(typeof oauth.clientSecret === "string" ? { clientSecret: oauth.clientSecret } : {}) };
		if (raw.enabled === false || disabledNames.includes(name)) server.disabled = true;
		out[name] = server;
	}
	return out;
}

function disabledServers(config: unknown): string[] {
	const list = config && typeof config === "object" && "disabledServers" in config ? config.disabledServers : undefined;
	return Array.isArray(list) ? list.filter(name => typeof name === "string") : [];
}

/** `<repo>/.omp/mcp.json` → `<repo>/.agents/mcp_config.json`; trả `true` nếu đã ghi hoặc xóa file cũ. */
export function syncRepoMcp(root: string): boolean {
	const target = join(root, ".agents", "mcp_config.json");
	const source = readJson(join(root, ".omp", "mcp.json"));
	if (!source) {
		if (!existsSync(target)) return false;
		rmSync(target, { force: true });
		return true;
	}
	return writeIfChanged(target, `${JSON.stringify({ mcpServers: convertMcp(source, disabledServers(source)) }, null, 2)}\n`);
}

/** Server OMP toàn cục vào `~/.gemini/config/mcp_config.json`; giữ server riêng của agy; danh sách bridge quản lý ở `sync-state.json`. */
export async function syncGlobalMcp(env: SyncEnv): Promise<boolean> {
	const source = readJson(join(env.home, ".omp", "agent", "mcp.json"));
	const target = join(env.home, ".gemini", "config", "mcp_config.json");
	const stateFile = join(env.stateDir, "sync-state.json");
	const state = readJson(stateFile);
	const managed: string[] = state && typeof state === "object" && "managedMcp" in state && Array.isArray(state.managedMcp) ? state.managedMcp : [];
	const current = readJson(target);
	const servers: Record<string, unknown> = { ...(current && typeof current === "object" && "mcpServers" in current && current.mcpServers && typeof current.mcpServers === "object" ? current.mcpServers : {}) };
	for (const name of managed) delete servers[name];
	const nextManaged: string[] = [];
	for (const [name, server] of Object.entries(source ? convertMcp(source, disabledServers(source)) : {})) {
		if (name in servers) continue; // server agy tự cấu hình cùng tên: agy giữ quyền
		servers[name] = server;
		nextManaged.push(name);
	}
	const base = current && typeof current === "object" ? current : {};
	const changed = writeIfChanged(target, `${JSON.stringify({ ...base, mcpServers: servers }, null, 2)}\n`);
	writeIfChanged(stateFile, `${JSON.stringify({ ...(state && typeof state === "object" ? state : {}), managedMcp: nextManaged }, null, 2)}\n`);
	return changed;
}

export async function syncGlobal(env: SyncEnv): Promise<SyncResult> {
	const written: string[] = [];
	const commandDir = join(env.stateDir, "commands", "global");
	const commands = await commandsOf(globalModules(env.home), env.home);
	if (writeCommandSkills(commandDir, commands)) written.push(commandDir);
	const entries = [
		join(env.home, ".omp", "agent", "skills"),
		join(env.home, ".agents", "skills"),
		...enabledPluginRoots(join(env.home, ".omp", "plugins")).flatMap(pluginSkillDirs),
		...(commands.size ? [commandDir] : []),
	].filter(isDir);
	const unique = [...new Set(entries)];
	const manifest = join(env.home, ".gemini", "config", "skills.json");
	if (writeIfChanged(manifest, `${JSON.stringify({ entries: unique.map(path => ({ path })) }, null, 2)}\n`)) written.push(manifest);

	// Symlink lẻ trong thư mục Skill của agy trỏ vào thư mục đã có trong manifest → trùng tên, gỡ.
	const covered = unique.map(path => `${realpathSync(path)}/`);
	for (const dir of [join(env.home, ".gemini", "config", "skills"), join(env.home, ".gemini", "skills")]) {
		if (!existsSync(dir)) continue;
		for (const name of readdirSync(dir)) {
			const link = join(dir, name);
			if (!lstatSync(link).isSymbolicLink()) continue;
			const target = existsSync(link) ? `${realpathSync(link)}/` : "";
			if (target && covered.some(prefix => target.startsWith(prefix))) {
				rmSync(link);
				written.push(link);
			}
		}
	}
	if (await syncGlobalMcp(env)) written.push(join(env.home, ".gemini", "config", "mcp_config.json"));
	return { changed: written.length > 0, written };
}

export function syncEnv(): SyncEnv {
	return { home: process.env.AGY_BRIDGE_HOME ?? homedir(), stateDir: process.env.AGY_BRIDGE_STATE_DIR ?? join(homedir(), ".gemini", "antigravity-cli", "omp-bridge") };
}

/** Root hệ sinh thái: `<eco>/OS Intelligence/11-factory/agy-bridge`. */
export const ECOSYSTEM_ROOT = resolve(import.meta.dir, "../../..");

/** Repo có `.omp/` trong hệ sinh thái: Intelligence, Staff, Projects, Builder và worktree `OS Worktree/<repo>/<tên>`. */
export function ecosystemRepos(eco = ECOSYSTEM_ROOT): string[] {
	const children = (dir: string) => (existsSync(dir) ? readdirSync(dir).map(name => join(dir, name)).filter(isDir) : []);
	const candidates = [
		join(eco, "OS Intelligence"),
		...["OS Staff", "OS Projects", "OS Builder"].flatMap(group => children(join(eco, group))),
		...children(join(eco, "OS Worktree")).flatMap(children),
	];
	return candidates.filter(dir => existsSync(join(dir, ".omp")));
}

/** Hook bridge vào `~/.gemini/config/hooks.json` (giữ `orca-status` và hook khác) + quyền (a) giống OMP trong settings agy. */
export function install(env: SyncEnv, eco = ECOSYSTEM_ROOT): string[] {
	const written: string[] = [];
	const command = `bun "${join(import.meta.dir, "hook.ts")}"`;
	const handler = (timeout: number) => ({ type: "command", command, timeout });
	const hooksFile = join(env.home, ".gemini", "config", "hooks.json");
	const hooks = readJson(hooksFile);
	const nextHooks = {
		...(hooks && typeof hooks === "object" ? hooks : {}),
		"ai-os-omp-bridge": {
			PreInvocation: [handler(60)],
			// check-gate chạy `scripts/check` tới 10 phút ở agent_end.
			Stop: [handler(620)],
			PreToolUse: [{ matcher: "*", hooks: [handler(60)] }],
		},
	};
	if (writeIfChanged(hooksFile, `${JSON.stringify(nextHooks, null, 2)}\n`)) written.push(hooksFile);

	const settingsFile = join(env.home, ".gemini", "antigravity-cli", "settings.json");
	const settings = readJson(settingsFile);
	const base = settings && typeof settings === "object" ? (settings as Record<string, unknown>) : {};
	const permissions = base.permissions && typeof base.permissions === "object" ? (base.permissions as Record<string, unknown>) : {};
	const allow = Array.isArray(permissions.allow) ? permissions.allow.filter(item => typeof item === "string") : [];
	const wanted = [`read_file(${eco})`, `write_file(${eco})`, "command(*)"];
	const nextAllow = [...allow, ...wanted.filter(item => !allow.includes(item))];
	if (writeIfChanged(settingsFile, `${JSON.stringify({ ...base, permissions: { ...permissions, allow: nextAllow } }, null, 2)}\n`)) written.push(settingsFile);
	return written;
}

if (import.meta.main) {
	const [flag, value] = process.argv.slice(2);
	const env = syncEnv();
	if (flag === "--repo" && value) console.log(JSON.stringify(await syncRepo(resolve(value), env), null, 2));
	else if (flag === "--all" || flag === "--install") {
		const report: Record<string, unknown> = {};
		if (flag === "--install") report.install = install(env);
		report.global = await syncGlobal(env);
		for (const repo of ecosystemRepos()) report[repo] = await syncRepo(repo, env);
		console.log(JSON.stringify(report, null, 2));
	} else console.error("Dùng: bun sync.ts --repo <path> | --all | --install");
}
