import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { convertMcp, syncGlobalMcp, syncRepoMcp } from "./sync";

let root: string;
let home: string;
let stateDir: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "agy-mcp-"));
	home = join(root, "home");
	stateDir = join(root, "state");
	mkdirSync(join(home, ".omp/agent"), { recursive: true });
	mkdirSync(join(home, ".gemini/config"), { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const agyConfig = () => JSON.parse(readFileSync(join(home, ".gemini/config/mcp_config.json"), "utf8")).mcpServers;

test("converts OMP server entries to the agy schema", () => {
	expect(
		convertMcp(
			{
				mcpServers: {
					canva: { type: "http", url: "https://mcp.canva.com/mcp", timeout: 5, instructions: "x", oauth: { scope: "a" } },
					rea: { type: "stdio", command: "rea", args: ["mcp"], env: { A: "1" }, enabled: false },
					penpot: { type: "sse", url: "http://localhost:9001/mcp/stream?userToken=t" },
					remoteApi: { type: "http", url: "https://c.dev/mcp", headers: { "x-key": "k" } },
				},
			},
			[],
		),
	).toEqual({
		canva: { serverUrl: "https://mcp.canva.com/mcp" },
		rea: { command: "rea", args: ["mcp"], env: { A: "1" }, disabled: true },
		penpot: { command: "npx", args: ["-y", "mcp-remote", "http://localhost:9001/mcp/stream?userToken=t"] },
		remoteApi: { serverUrl: "https://c.dev/mcp", headers: { "x-key": "k" } },
	});
	expect(convertMcp({ mcpServers: { figma: { type: "http", url: "u" } } }, ["figma"])).toEqual({ figma: { serverUrl: "u", disabled: true } });
});

test("global sync keeps agy-only servers, adds OMP servers and removes ones OMP dropped", async () => {
	writeFileSync(join(home, ".gemini/config/mcp_config.json"), JSON.stringify({ mcpServers: { figma: { serverUrl: "f" }, "chrome-devtools": { command: "npx", disabled: true } } }));
	writeFileSync(join(home, ".omp/agent/mcp.json"), JSON.stringify({ mcpServers: { canva: { type: "http", url: "c" }, excalidraw: { type: "http", url: "e" } } }));
	await syncGlobalMcp({ home, stateDir });
	expect(Object.keys(agyConfig()).sort()).toEqual(["canva", "chrome-devtools", "excalidraw", "figma"]);
	expect(agyConfig()["chrome-devtools"].disabled).toBe(true);

	writeFileSync(join(home, ".omp/agent/mcp.json"), JSON.stringify({ mcpServers: { canva: { type: "http", url: "c2" } } }));
	await syncGlobalMcp({ home, stateDir });
	expect(Object.keys(agyConfig()).sort()).toEqual(["canva", "chrome-devtools", "figma"]);
	expect(agyConfig().canva.serverUrl).toBe("c2");
});

test("an agy server with the same name as an OMP server is left alone", async () => {
	writeFileSync(join(home, ".gemini/config/mcp_config.json"), JSON.stringify({ mcpServers: { canva: { serverUrl: "mine" } } }));
	writeFileSync(join(home, ".omp/agent/mcp.json"), JSON.stringify({ mcpServers: { canva: { type: "http", url: "omp" } } }));
	await syncGlobalMcp({ home, stateDir });
	expect(agyConfig().canva.serverUrl).toBe("mine");
});

test("repo sync writes the workspace MCP config", async () => {
	const repo = join(root, "repo");
	mkdirSync(join(repo, ".omp"), { recursive: true });
	writeFileSync(join(repo, ".omp/mcp.json"), JSON.stringify({ mcpServers: { rea: { type: "stdio", command: "rea", args: ["mcp"] } } }));
	expect(syncRepoMcp(repo)).toBe(true);
	expect(JSON.parse(readFileSync(join(repo, ".agents/mcp_config.json"), "utf8"))).toEqual({ mcpServers: { rea: { command: "rea", args: ["mcp"] } } });
	expect(syncRepoMcp(repo)).toBe(false);
});
