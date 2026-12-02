import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import builderBoundary, { isBuilderArtifact, isInsideBuilder, needsReminder, targetPaths } from "./builder-boundary.ts";

const root = mkdtempSync(join(tmpdir(), "builder-boundary-"));
mkdirSync(join(root, "OS Builder", "app-mau"), { recursive: true });
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("isBuilderArtifact", () => {
	test("nhận các tên artifact Builder hay gặp", () => {
		for (const name of ["prd.md", "PRD.md", "app-mau-prd.md", "IMPLEMENTATION_PLAN.md", "implementation-plan.md", "TEST_PLAN.md", "MASTER_PROMPT.md", "opendesign-prompt.md"])
			expect(isBuilderArtifact(`/x/${name}`)).toBe(true);
	});

	test("không nhầm file thường có chữ gần giống", () => {
		for (const name of ["WORK.md", "WORKSTREAM.md", "prdx-notes.md", "approved.md", "testing.md", "plan.md", "prompt.md"])
			expect(isBuilderArtifact(`/x/${name}`)).toBe(false);
	});
});

describe("targetPaths", () => {
	test("write lấy path, resolve theo cwd", () => {
		expect(targetPaths("write", { path: "work/a/outputs/prd.md", content: "" }, "/p")).toEqual(["/p/work/a/outputs/prd.md"]);
	});

	test("edit lấy mọi header [path#TAG]", () => {
		const input = "[docs/PRD.md#AB12]\nPUT 1.=1:\n+x\n[/abs/TEST_PLAN.md#00ff]\nCUT 2.=3";
		expect(targetPaths("edit", { input }, "/p")).toEqual(["/p/docs/PRD.md", "/abs/TEST_PLAN.md"]);
	});

	test("tool khác hoặc input hỏng → rỗng", () => {
		expect(targetPaths("bash", { command: "echo > prd.md" }, "/p")).toEqual([]);
		expect(targetPaths("write", null, "/p")).toEqual([]);
	});
});

describe("isInsideBuilder / needsReminder", () => {
	test("trong OS Builder thì không nhắc", () => {
		expect(needsReminder(join(root, "OS Builder", "app-mau", "docs", "PRD.md"))).toBe(false);
	});

	test("worktree của app Builder tính là trong repo app", () => {
		expect(isInsideBuilder(join(root, "OS Worktree", "app-mau", "ui", "TEST_PLAN.md"))).toBe(true);
		expect(isInsideBuilder(join(root, "OS Worktree", "brand-mau", "x", "prd.md"))).toBe(false);
	});

	test("Project hoặc Intelligence ghi PRD/prompt thì nhắc", () => {
		expect(needsReminder(join(root, "OS Projects", "brand-mau", "work", "app-mau", "outputs", "prd.md"))).toBe(true);
		expect(needsReminder(join(root, "OS Intelligence", "03-work", "app", "IMPLEMENTATION_PLAN.md"))).toBe(true);
	});

	test("mẫu trong thư mục Skill không nhắc", () => {
		expect(needsReminder(join(root, "OS Intelligence", ".agents", "skills", "vibe-coding", "assets", "PRD.md"))).toBe(false);
	});
});

describe("wiring", () => {
	type Handler = (event: unknown, ctx: unknown) => Promise<{ additionalContext?: string } | undefined>;
	let handler: Handler | undefined;
	builderBoundary({ on: (name: string, fn: Handler) => (name === "tool_result" ? (handler = fn) : undefined) } as never);
	const ctx = (kind = "main", session = "s1") => ({ agent: { kind }, cwd: join(root, "OS Projects", "brand-mau"), sessionManager: { getSessionId: () => session } });
	const write = (path: string, isError = false) => ({ toolName: "write", input: { path, content: "x" }, isError });

	test("nhắc một lần mỗi path mỗi session", async () => {
		const first = await handler?.(write("work/a/outputs/prd.md"), ctx());
		expect(first?.additionalContext).toContain("Builder App Agent");
		expect(await handler?.(write("work/a/outputs/prd.md"), ctx())).toBeUndefined();
		expect((await handler?.(write("work/a/outputs/prd.md"), ctx("main", "s2")))?.additionalContext).toBeDefined();
	});

	test("sub-agent, tool lỗi, file thường không nhắc", async () => {
		expect(await handler?.(write("work/b/prd.md"), ctx("sub"))).toBeUndefined();
		expect(await handler?.(write("work/c/prd.md", true), ctx())).toBeUndefined();
		expect(await handler?.(write("work/a/WORKSTREAM.md"), ctx())).toBeUndefined();
	});
});
