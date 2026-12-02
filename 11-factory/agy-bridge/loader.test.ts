import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { discoverModules, enabledPluginRoots, loadRegistry } from "./loader";
import { newOutbox } from "./runtime";

let root: string;
let cwd: string;
let home: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "agy-loader-"));
	cwd = join(root, "repo");
	home = join(root, "home");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function put(path: string, text: string): string {
	mkdirSync(join(path, ".."), { recursive: true });
	writeFileSync(path, text);
	return path;
}

const HOOK = (name: string) => `export default function (pi) { pi.on("before_agent_start", async () => ({ message: { customType: "${name}", content: "${name}" } })); }\n`;

test("discovers modules in OMP order, skips Orca-managed files and plugin extras", () => {
	const projectExt = put(join(cwd, ".omp/extensions/a.ts"), HOOK("project-ext"));
	const userExt = put(join(home, ".omp/agent/extensions/b.ts"), HOOK("user-ext"));
	put(join(home, ".omp/agent/extensions/orca.ts"), `// @orca-managed-pi-extension\n${HOOK("orca")}`);
	put(join(home, ".omp/agent/extensions/notes.md"), "not code");
	const preHook = put(join(cwd, ".omp/hooks/pre/c.ts"), HOOK("pre"));
	const userHook = put(join(home, ".omp/agent/hooks/post/d.ts"), HOOK("user-post"));
	const plugin = join(root, "cache/sp");
	const pluginExt = put(join(plugin, ".pi/extensions/sp.ts"), HOOK("plugin"));
	put(join(plugin, "package.json"), JSON.stringify({ pi: { extensions: ["./.pi/extensions/sp.ts"] } }));
	put(join(cwd, ".omp/plugins/omp-plugins.lock.json"), JSON.stringify({ plugins: { sp: { enabled: true }, off: { enabled: false } } }));
	mkdirSync(join(cwd, ".omp/plugins/node_modules"), { recursive: true });
	symlinkSync(plugin, join(cwd, ".omp/plugins/node_modules/sp"));
	put(join(root, "cache/off/package.json"), JSON.stringify({ pi: { extensions: ["./x.ts"] } }));
	symlinkSync(join(root, "cache/off"), join(cwd, ".omp/plugins/node_modules/off"));
	Bun.spawnSync(["ln", "-s", join(root, "missing-target.ts"), join(cwd, ".omp/hooks/pre/broken.ts")]);

	expect(discoverModules(cwd, home)).toEqual([projectExt, userExt, preHook, userHook, realpathSync(pluginExt)]);
});

test("enabled plugins resolve through node_modules like OMP: npm (incl. scoped) and marketplace symlinks alike", () => {
	const plugins = join(home, ".omp/plugins");
	put(join(plugins, "node_modules/@acme/tool/package.json"), JSON.stringify({ name: "@acme/tool" }));
	const market = join(root, "cache/miro");
	put(join(market, "package.json"), "{}");
	symlinkSync(market, join(plugins, "node_modules/miro"));
	put(join(plugins, "omp-plugins.lock.json"), JSON.stringify({ plugins: { "@acme/tool": { enabled: true }, miro: { enabled: true }, gone: { enabled: true } } }));
	expect(enabledPluginRoots(plugins)).toEqual([realpathSync(join(plugins, "node_modules/@acme/tool")), realpathSync(market)]);
});

test("a module that throws on import is reported without blocking the others", async () => {
	const good = put(join(cwd, ".omp/hooks/pre/good.ts"), HOOK("good"));
	const bad = put(join(cwd, ".omp/hooks/pre/bad.ts"), `throw new Error("boom");\n`);
	const outbox = newOutbox();
	const { registry, errors } = await loadRegistry([bad, good], () => outbox);
	expect(errors.length).toBe(1);
	expect(errors[0]).toContain("bad.ts");
	expect(registry.handlers.get("before_agent_start")?.length).toBe(1);
});
