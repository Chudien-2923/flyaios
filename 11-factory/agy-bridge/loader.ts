// agy-bridge — tìm và nạp hook/extension của OMP theo đúng thứ tự OMP (omp://extension-loading.md):
// extension project → extension user → hook project pre|post → hook user pre|post → extension của plugin đang bật.
// Project chỉ là `<cwd>/.omp` (OMP không đi lên thư mục cha).
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import * as shim from "./shim/pi-coding-agent";
import { createPi, type Outbox, type Registry } from "./runtime";

const CODE = /^[^.].*\.(ts|js)$/;
const ORCA_MANAGED = "@orca-managed-pi-extension";

function scan(dir: string): string[] {
	if (!existsSync(dir)) return [];
	return readdirSync(dir)
		.filter(name => CODE.test(name) && !name.endsWith(".d.ts") && !name.endsWith(".test.ts"))
		.sort()
		.map(name => join(dir, name));
}

function readJson(path: string): unknown {
	try {
		return JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return undefined;
	}
}

/** Thư mục plugin OMP đang bật trong `pluginsDir`, theo đúng bề mặt runtime của OMP: `omp-plugins.lock.json` (bật/tắt) + `node_modules/<tên>` — chung cho plugin npm, `omp plugin link` và marketplace (symlink vào cache). Trả realpath. */
export function enabledPluginRoots(pluginsDir: string): string[] {
	const lock = readJson(join(pluginsDir, "omp-plugins.lock.json"));
	const enabled = lock && typeof lock === "object" && "plugins" in lock && lock.plugins && typeof lock.plugins === "object" ? lock.plugins : {};
	const roots: string[] = [];
	for (const [name, state] of Object.entries(enabled)) {
		if (!state || typeof state !== "object" || !("enabled" in state) || state.enabled !== true) continue;
		const path = join(pluginsDir, "node_modules", name);
		if (existsSync(path)) roots.push(realpathSync(path));
	}
	return roots;
}

function manifestEntries(pkg: unknown, field: "extensions" | "skills"): string[] {
	if (!pkg || typeof pkg !== "object") return [];
	for (const key of ["omp", "pi"] as const) {
		const section = key in pkg ? pkg[key as keyof typeof pkg] : undefined;
		const list = section && typeof section === "object" && field in section ? section[field as keyof typeof section] : undefined;
		if (Array.isArray(list) && list.length) return list.filter((entry): entry is string => typeof entry === "string");
	}
	return [];
}

/** Đường dẫn trong `package.json` (`omp|pi.<field>`) của plugin, đã resolve; file hoặc thư mục. */
export function pluginManifestPaths(root: string, field: "extensions" | "skills"): string[] {
	return manifestEntries(readJson(join(root, "package.json")), field).map(entry => resolve(root, entry));
}

function pluginExtensions(root: string): string[] {
	const files: string[] = [];
	for (const path of pluginManifestPaths(root, "extensions")) {
		if (!existsSync(path)) continue;
		if (statSync(path).isFile()) files.push(path);
		else {
			const index = ["index.ts", "index.js"].map(name => join(path, name)).find(existsSync);
			files.push(...(index ? [index] : scan(path)));
		}
	}
	return files;
}

export function discoverModules(cwd: string, home: string): string[] {
	const agentDir = join(home, ".omp", "agent");
	const candidates = [
		...scan(join(cwd, ".omp", "extensions")),
		...scan(join(agentDir, "extensions")),
		...scan(join(cwd, ".omp", "hooks", "pre")),
		...scan(join(cwd, ".omp", "hooks", "post")),
		...scan(join(agentDir, "hooks", "pre")),
		...scan(join(agentDir, "hooks", "post")),
		...[join(cwd, ".omp", "plugins"), join(home, ".omp", "plugins")].flatMap(enabledPluginRoots).flatMap(pluginExtensions),
	];
	const seen = new Set<string>();
	return candidates.filter(path => {
		try {
			const real = realpathSync(path);
			if (seen.has(real)) return false;
			seen.add(real);
			return !readFileSync(path, "utf8").includes(ORCA_MANAGED);
		} catch {
			return false;
		}
	});
}

let shimInstalled = false;
/** Hook import package OMP lúc chạy → trả module thay thế, không tải package thật. */
function installShim(): void {
	if (shimInstalled) return;
	shimInstalled = true;
	Bun.plugin({
		name: "agy-bridge-omp-shim",
		setup(builder) {
			for (const specifier of ["@oh-my-pi/pi-coding-agent", "@earendil-works/pi-coding-agent"])
				builder.module(specifier, () => ({ exports: shim, loader: "object" }));
		},
	});
}

/** Import từng module (lỗi một module không chặn module khác) rồi gọi factory với `pi` giả. */
export async function loadRegistry(paths: string[], outbox: () => Outbox): Promise<{ registry: Registry; errors: string[] }> {
	installShim();
	const registry: Registry = { handlers: new Map(), commands: new Map() };
	const pi = createPi(registry, outbox);
	const errors: string[] = [];
	for (const path of paths) {
		try {
			// mtime trong query: hook sửa xong có hiệu lực ở conversation mới, như OMP nạp lại khi mở phiên.
			const module = await import(`${path}?v=${statSync(path).mtimeMs}`);
			if (typeof module.default === "function") await module.default(pi);
		} catch (error) {
			errors.push(`${path}: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
	return { registry, errors };
}
