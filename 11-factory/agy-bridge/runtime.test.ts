import { afterAll, beforeAll, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRegistry } from "./loader";
import { createCtx, emit, newOutbox } from "./runtime";

const FACTORY = join(import.meta.dir, "..");
let eco: string;
let repo: string;

beforeAll(() => {
	eco = mkdtempSync(join(tmpdir(), "agy-runtime-"));
	mkdirSync(join(eco, "OS Intelligence/11-factory"), { recursive: true });
	writeFileSync(join(eco, "OS Intelligence/11-factory/catalog.md"), "# Catalog\n\n## Staff\n- other-staff — Một Staff khác — OS Staff/other-staff\n");
	repo = join(eco, "OS Staff/mia-test");
	mkdirSync(join(repo, ".omp/hooks/pre"), { recursive: true });
	writeFileSync(join(repo, "AGENTS.md"), "# Mia\n- ID: mia-test\n");
	copyFileSync(join(FACTORY, "shared-runtime/ecosystem-catalog.ts"), join(repo, ".omp/hooks/pre/ecosystem-catalog.ts"));
	copyFileSync(join(FACTORY, "staff-runtime/learn.ts"), join(repo, ".omp/hooks/pre/learn.ts"));
});
afterAll(() => rmSync(eco, { recursive: true, force: true }));

async function setup(kind: "main" | "sub") {
	const outbox = newOutbox();
	const { registry, errors } = await loadRegistry(
		[join(repo, ".omp/hooks/pre/ecosystem-catalog.ts"), join(repo, ".omp/hooks/pre/learn.ts")],
		() => outbox,
	);
	expect(errors).toEqual([]);
	const ctx = createCtx({ cwd: repo, main: kind === "main", sessionId: "conv-1", sessionFile: "/tmp/t.jsonl", branch: [], outbox: () => outbox });
	return { registry, ctx, outbox };
}

test("real ecosystem-catalog hook injects the catalog for the main agent", async () => {
	const { registry, ctx } = await setup("main");
	const results = await emit(registry, "before_agent_start", { prompt: "xin chào", reason: "user" }, ctx);
	const message = results.map(result => (result as { message?: { customType: string; content: string } })?.message).find(Boolean);
	expect(message?.customType).toBe("ai-os.ecosystem-catalog");
	expect(message?.content).toContain("other-staff");
	expect(message?.content).not.toContain("mia-test —");
});

test("sub-agents get nothing from the catalog hook", async () => {
	const { registry, ctx } = await setup("sub");
	const results = await emit(registry, "before_agent_start", { prompt: "xin chào", reason: "user" }, ctx);
	expect(results.filter(Boolean)).toEqual([]);
});

test("real learn hook registers /learn through the OMP package shim", async () => {
	const { registry, ctx } = await setup("main");
	await emit(registry, "session_start", {}, ctx);
	expect(registry.commands.has("learn")).toBe(true);
});
