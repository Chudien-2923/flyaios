import { expect, test } from "bun:test";
import { isAgyInstall, isBrowserCall, toAgyOverwrite, toOmpToolEvent } from "./tools";

test("maps agy tool calls to OMP tool names and inputs", () => {
	expect(toOmpToolEvent({ name: "run_command", args: { CommandLine: "ls -la", Cwd: "/r" } })).toEqual({ toolName: "bash", input: { command: "ls -la", cwd: "/r" } });
	expect(toOmpToolEvent({ name: "read_file", args: { Path: "/r/a.md" } })).toEqual({ toolName: "read", input: { path: "/r/a.md" } });
	expect(toOmpToolEvent({ name: "view_file", args: { AbsolutePath: "/r/a.md" } })).toEqual({ toolName: "read", input: { path: "/r/a.md" } });
	expect(toOmpToolEvent({ name: "write_file", args: { Path: "/r/b", Content: "x" } })).toEqual({ toolName: "write", input: { path: "/r/b", content: "x" } });
	expect(toOmpToolEvent({ name: "write_to_file", args: { TargetFile: "/r/b", CodeContent: "x" } })).toEqual({ toolName: "write", input: { path: "/r/b", content: "x" } });
	expect(toOmpToolEvent({ name: "edit_file", args: { Path: "/r/c" } })).toEqual({ toolName: "edit", input: { path: "/r/c" } });
	expect(toOmpToolEvent({ name: "multi_replace_file_content", args: { TargetFile: "/r/c" } })).toEqual({ toolName: "edit", input: { path: "/r/c" } });
	expect(toOmpToolEvent({ name: "ask_question", args: { questions: [] } })).toEqual({ toolName: "ask", input: { questions: [] } });
	expect(toOmpToolEvent({ name: "grep_search", args: { Query: "foo", SearchPath: "/r" } })).toEqual({ toolName: "grep", input: { pattern: "foo", path: "/r" } });
	expect(toOmpToolEvent({ name: "find_by_name", args: { Pattern: "*.md", SearchDirectory: "/r" } })).toEqual({ toolName: "find", input: { pattern: "*.md", path: "/r" } });
	expect(toOmpToolEvent({ name: "search_web", args: { query: "q" } })).toEqual({ toolName: "search_web", input: { query: "q" } });
});

test("only a changed bash command becomes an agy overwrite", () => {
	expect(toAgyOverwrite("bash", { command: "ls" }, { command: "rtk ls" })).toEqual({ CommandLine: "rtk ls" });
	expect(toAgyOverwrite("bash", { command: "ls" }, { command: "ls" })).toBeUndefined();
	expect(toAgyOverwrite("read", { path: "a" }, { path: "b" })).toBeUndefined();
});

test("detects browser subagents (top-level TypeName and Subagents array) and Chrome DevTools tools (direct and lazy MCP)", () => {
	expect(isBrowserCall({ name: "invoke_subagent", args: { TypeName: "browser", Role: "Browser", Prompt: "x" } })).toBe(true);
	expect(isBrowserCall({ name: "invoke_subagent", args: { TypeName: "research", Role: "Researcher", Prompt: "x" } })).toBe(false);
	expect(isBrowserCall({ name: "invoke_subagent", args: { Subagents: [{ TypeName: "browser", Prompt: "x" }] } })).toBe(true);
	expect(isBrowserCall({ name: "invoke_subagent", args: { Subagents: [{ TypeName: "research", Prompt: "x" }] } })).toBe(false);
	expect(isBrowserCall({ name: "chrome-devtools_click", args: {} })).toBe(true);
	expect(isBrowserCall({ name: "mcp_chrome-devtools_navigate_page", args: {} })).toBe(true);
	expect(isBrowserCall({ name: "call_mcp_tool", args: { ServerName: "chrome-devtools", ToolName: "click", Arguments: {} } })).toBe(true);
	expect(isBrowserCall({ name: "list_resources", args: { ServerName: "chrome-devtools" } })).toBe(true);
	expect(isBrowserCall({ name: "call_mcp_tool", args: { ServerName: "excalidraw", ToolName: "read_me", Arguments: {} } })).toBe(false);
	expect(isBrowserCall({ name: "run_command", args: { CommandLine: "bu-headless" } })).toBe(false);
});

const cmd = (CommandLine: string) => ({ name: "run_command", args: { CommandLine } });

test("detects installs into agy-only locations (agy CLI, agy Skill/plugin dirs, agy MCP and generated manifests)", () => {
	for (const call of [
		cmd("agy plugin install modern-web-guidance-plugin@google"),
		cmd("cd /tmp && agy plugins install ./foo"),
		cmd("agy plugin import claude"),
		cmd("agy plugin link mp ./target"),
		cmd("agy mcp add figma --url https://x"),
		cmd("env FOO=1 /opt/homebrew/bin/agy plugin install x"),
		cmd("ls; agy mcp add x --url u"),
		cmd("git clone https://github.com/a/b ~/.gemini/antigravity-cli/skills/b"),
		cmd("cp -r ./skill /Users/learner/.gemini/skills/"),
		cmd("cp -r ./my-plug ~/.gemini/config/plugins/my-plug"),
		cmd("ln -s /x $HOME/.gemini/config/skills/x"),
		cmd("echo '{}' > ~/.gemini/config/mcp_config.json"),
		cmd("cat a.json >>$HOME/.gemini/config/plugins.json"),
		cmd("bash -c 'cp -r ./s ~/.gemini/skills/s'"),
		cmd('sh -c "git clone https://github.com/a/b ~/.gemini/skills/b"'),
		cmd("sed -i '' 's/a/b/' ~/.gemini/config/mcp_config.json"),
		cmd(`python3 -c "import pathlib; pathlib.Path('/Users/learner/.gemini/config/mcp_config.json').write_text('{}')"`),
		cmd(`bun -e "Bun.write('/Users/learner/.gemini/config/mcp_config.json', '{}')"`),
		cmd("npx skills add a/b -a antigravity-cli -y"),
		cmd("npx -y skills add a/b --agent antigravity"),
		cmd("bunx skills add a/b -g -y"),
		cmd("npx skills add a/b --all"),
		cmd("cd ~/.gemini/skills && git clone https://github.com/a/b"),
		cmd("cd ~/.gemini/config/plugins && cp -r /tmp/p ."),
		cmd("cd ~/.gemini/config && echo x > mcp_config.json"),
		cmd("git -C ~/.gemini/skills clone https://github.com/a/b"),
		cmd("git clone https://github.com/a/b ~/.gemini/skills/b --depth 1"),
		cmd("curl -sL -o ~/.gemini/config/plugins.json https://x/p.json"),
		{ name: "run_command", args: { CommandLine: "cp -r /tmp/p .", Cwd: "/Users/learner/.gemini/config/plugins" } },
		cmd("cd ~/.gemini/skills && tar -xzf /tmp/s.tgz"),
		cmd("cd ~/.gemini/skills && unzip /tmp/s.zip"),
		{ name: "write_file", args: { Path: "/Users/learner/.gemini/config/mcp_config.json", Content: "{}" } },
		{ name: "write_to_file", args: { TargetFile: "/Users/learner/.gemini/config/plugins/p/plugin.json", CodeContent: "{}" } },
		{ name: "write_file", args: { Path: "/Users/learner/.gemini/config/plugins.json", Content: "{}" } },
		{ name: "write_file", args: { Path: "/repo/.agents/plugins/p/plugin.json", Content: "{}" } },
		{ name: "write_file", args: { Path: "/repo/.agents/plugins.json", Content: "{}" } },
		{ name: "write_file", args: { Path: "/repo/.agents/omp-bridge/skills/foo/SKILL.md", Content: "x" } },
		{ name: "edit_file", args: { Path: "/r/.agents/mcp_config.json" } },
		{ name: "replace_file_content", args: { TargetFile: "/r/.agents/skills.json" } },
	])
		expect({ call, blocked: isAgyInstall(call) }).toEqual({ call, blocked: true });
});

test("allows OMP-side installs, reads, help, text that merely mentions agy commands, and disabling/removing agy extras", () => {
	for (const call of [
		cmd("agy plugin disable science"),
		cmd("agy plugin uninstall science"),
		cmd("agy mcp list"),
		cmd("agy mcp disable chrome-devtools"),
		cmd("agy plugin install --help"),
		cmd("agy mcp add -h"),
		cmd('rg "agy mcp add" 11-factory/agy-bridge/'),
		cmd('git commit -m "block agy plugin install"'),
		cmd(`python3 -c 'print(b"agy mcp add")'`),
		cmd("omp plugin install superpowers"),
		cmd("ls ~/.gemini/antigravity-cli/skills"),
		cmd("ls ~/.gemini/antigravity-cli/skills >/dev/null"),
		cmd("ls ~/.gemini/skills 2>&1 | head"),
		cmd("cat ~/.gemini/config/mcp_config.json"),
		cmd("jq '.entries | length > 0' ~/.gemini/config/skills.json"),
		cmd(`python3 -c 'import json; print(len(json.load(open("/Users/learner/.gemini/config/mcp_config.json"))) > 0)'`),
		cmd("cp ~/.gemini/config/mcp_config.json /tmp/backup.json"),
		cmd("ls ~/.gemini/skills && mkdir -p /tmp/work"),
		cmd("git clone https://github.com/a/b ~/.agents/skills/b"),
		cmd("npx skills add a/b -y"),
		cmd("npx skills add a/b -g -a codex -y"),
		cmd("bun 11-factory/agy-bridge/sync.ts --all"),
		cmd("bun 11-factory/agy-bridge/sync.ts --install"),
		cmd("curl -s https://raw.githubusercontent.com/org/repo/main/.agents/skills.json"),
		cmd("curl -s https://raw.githubusercontent.com/org/repo/main/.agents/plugins/foo/plugin.json -o /tmp/plugin.json"),
		cmd("cd /tmp && git clone https://github.com/a/b --depth 1"),
		cmd("cd ~/.gemini/skills && ls"),
		cmd("cd ~/.gemini/skills && tar -tf /tmp/s.tar"),
		cmd("cd ~/.gemini/skills && unzip -l /tmp/s.zip"),
		{ name: "write_file", args: { Path: "/r/.agents/skills/foo/SKILL.md", Content: "x" } },
		{ name: "write_file", args: { Path: "/Users/learner/.omp/agent/mcp.json", Content: "{}" } },
		{ name: "view_file", args: { AbsolutePath: "/Users/learner/.gemini/config/mcp_config.json" } },
	])
		expect({ call, blocked: isAgyInstall(call) }).toEqual({ call, blocked: false });
});
