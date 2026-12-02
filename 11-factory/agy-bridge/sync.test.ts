import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { syncGlobal, syncRepo } from "./sync";

let root: string;
let home: string;
let stateDir: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "agy-sync-"));
	home = join(root, "home");
	stateDir = join(root, "state");
	mkdirSync(home);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function put(path: string, text: string): void {
	mkdirSync(join(path, ".."), { recursive: true });
	writeFileSync(path, text);
}

function staffRepo(): string {
	const repo = join(root, "staff");
	put(join(repo, ".omp/config.yml"), "skills:\n  customDirectories:\n    - skills\n");
	put(join(repo, "skills/caption/SKILL.md"), "---\nname: caption\ndescription: Viết caption.\n---\n");
	const plugin = join(root, "cache/sp");
	put(join(plugin, "package.json"), JSON.stringify({ pi: { skills: ["./skills"] } }));
	put(join(plugin, "skills/brainstorming/SKILL.md"), "---\nname: brainstorming\ndescription: x\n---\n");
	put(join(repo, ".omp/plugins/omp-plugins.lock.json"), JSON.stringify({ plugins: { sp: { enabled: true } } }));
	mkdirSync(join(repo, ".omp/plugins/node_modules"), { recursive: true });
	symlinkSync(plugin, join(repo, ".omp/plugins/node_modules/sp"));
	put(join(repo, ".omp/hooks/pre/cmd.ts"), `export default function (pi) { pi.on("session_start", async () => pi.registerCommand("chot", { description: "Chốt bài học", handler() {} })); }\n`);
	Bun.spawnSync(["git", "init", "-q", repo]);
	return repo;
}

test("writes skills.json from OMP config; plugin and command skills are mirrored inside the repo; second run is a no-op", async () => {
	const repo = staffRepo();
	const first = await syncRepo(repo, { home, stateDir });
	expect(first.changed).toBe(true);
	const manifest = JSON.parse(readFileSync(join(repo, ".agents/skills.json"), "utf8"));
	const paths: string[] = manifest.entries.map((entry: { path: string }) => entry.path);
	const mirror = join(repo, ".agents/omp-bridge/skills");
	expect(paths).toEqual([join(repo, "skills"), mirror]);
	expect(readFileSync(join(mirror, "brainstorming/SKILL.md"), "utf8")).toContain("name: brainstorming");
	expect(readFileSync(join(mirror, "chot/SKILL.md"), "utf8")).toContain('description: "Chốt bài học"');

	expect((await syncRepo(repo, { home, stateDir })).changed).toBe(false);
	const exclude = readFileSync(join(repo, ".git/info/exclude"), "utf8").split("\n");
	expect(exclude.filter(line => line === ".agents/skills.json").length).toBe(1);
	expect(exclude).toContain(".agents/omp-bridge/");
});

test("a repo skill wins over a plugin skill with the same name, as in OMP", async () => {
	const repo = staffRepo();
	put(join(repo, ".omp/skills/brainstorming/SKILL.md"), "---\nname: brainstorming\ndescription: bản của repo\n---\n");
	await syncRepo(repo, { home, stateDir });
	expect(existsSync(join(repo, ".agents/omp-bridge/skills/brainstorming"))).toBe(false);
});

test("a plugin skill change refreshes the mirror", async () => {
	const repo = staffRepo();
	await syncRepo(repo, { home, stateDir });
	put(join(root, "cache/sp/skills/brainstorming/SKILL.md"), "---\nname: brainstorming\ndescription: bản mới\n---\n");
	expect((await syncRepo(repo, { home, stateDir })).changed).toBe(true);
	expect(readFileSync(join(repo, ".agents/omp-bridge/skills/brainstorming/SKILL.md"), "utf8")).toContain("bản mới");
});

test("a directory without .omp gets no generated files", async () => {
	const plain = join(root, "plain");
	mkdirSync(plain);
	const result = await syncRepo(plain, { home, stateDir });
	expect(result.changed).toBe(false);
	expect(existsSync(join(plain, ".agents"))).toBe(false);
});

test("trailing slash on repo root does not mirror repo-internal skills, and removing mcp cleans up stale config", async () => {
	const repo = staffRepo();
	put(join(repo, ".omp/mcp.json"), JSON.stringify({ mcpServers: { rea: { url: "https://example.com/mcp" } } }));
	await syncRepo(`${repo}/`, { home, stateDir });
	expect(existsSync(join(repo, ".agents/omp-bridge/skills/caption"))).toBe(false);
	expect(existsSync(join(repo, ".agents/mcp_config.json"))).toBe(true);
	rmSync(join(repo, ".omp/mcp.json"));
	await syncRepo(repo, { home, stateDir });
	expect(existsSync(join(repo, ".agents/mcp_config.json"))).toBe(false);
});

test("global manifest points at OMP user skill dirs and drops duplicate symlinks", async () => {
	put(join(home, ".agents/skills/orca-cli/SKILL.md"), "---\nname: orca-cli\ndescription: x\n---\n");
	mkdirSync(join(home, ".gemini/config/skills"), { recursive: true });
	Bun.spawnSync(["ln", "-s", join(home, ".agents/skills/orca-cli"), join(home, ".gemini/config/skills/orca-cli")]);
	put(join(home, ".gemini/config/skills/own-skill/SKILL.md"), "---\nname: own-skill\ndescription: x\n---\n");
	await syncGlobal({ home, stateDir });
	const manifest = JSON.parse(readFileSync(join(home, ".gemini/config/skills.json"), "utf8"));
	expect(manifest.entries.map((entry: { path: string }) => entry.path)).toContain(join(home, ".agents/skills"));
	expect(readdirSync(join(home, ".gemini/config/skills"))).toEqual(["own-skill"]);
});
