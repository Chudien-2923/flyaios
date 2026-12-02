import { afterEach, beforeEach, expect, test } from "bun:test";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type AgyInput, Bridge, type BridgeEnv } from "./dispatch";

const FACTORY = join(import.meta.dir, "..");
let eco: string;
let env: BridgeEnv;

beforeEach(() => {
	eco = mkdtempSync(join(tmpdir(), "agy-hook-"));
	mkdirSync(join(eco, "OS Intelligence/11-factory"), { recursive: true });
	writeFileSync(join(eco, "OS Intelligence/11-factory/catalog.md"), "# Catalog\n\n## Staff\n- other-staff — Staff khác — OS Staff/other-staff\n");
	mkdirSync(join(eco, "home"));
	env = { home: join(eco, "home"), stateDir: join(eco, "state"), now: () => new Date("2026-11-22T10:00:00+07:00"), handlerTimeoutMs: 1_500, endTimeoutMs: 1_500 };
});
afterEach(() => rmSync(eco, { recursive: true, force: true }));

function staffRepo(name: string, extraHooks: Record<string, string> = {}): string {
	const repo = join(eco, "OS Staff", name);
	mkdirSync(join(repo, ".omp/hooks/pre"), { recursive: true });
	mkdirSync(join(repo, "scripts"), { recursive: true });
	writeFileSync(join(repo, "AGENTS.md"), `# ${name}\n- ID: ${name}\n`);
	writeFileSync(join(repo, "MEMORY.md"), "# Memory\n- bài-học-chung-test\n");
	writeFileSync(join(repo, ".omp/learning-loop.json"), '{"brands":[]}');
	copyFileSync(join(FACTORY, "staff-runtime/learning-loop.ts"), join(repo, ".omp/hooks/pre/learning-loop.ts"));
	copyFileSync(join(FACTORY, "staff-runtime/recall.mjs"), join(repo, "scripts/recall.mjs"));
	copyFileSync(join(FACTORY, "shared-runtime/ecosystem-catalog.ts"), join(repo, ".omp/hooks/pre/ecosystem-catalog.ts"));
	for (const [file, text] of Object.entries(extraHooks)) writeFileSync(join(repo, ".omp/hooks/pre", file), text);
	return repo;
}

/** Một conversation agy giả: transcript + thư mục artifact. */
function conversation(id: string, cwd: string) {
	const artifact = join(eco, "brain", id);
	const logs = join(artifact, ".system_generated/logs");
	mkdirSync(logs, { recursive: true });
	const transcript = join(logs, "transcript_full.jsonl");
	writeFileSync(transcript, "");
	const base = { conversationId: id, cwd, transcriptPath: transcript, artifactDirectoryPath: artifact };
	return {
		user(text: string, bridge: Bridge) {
			appendFileSync(transcript, `${JSON.stringify({ step_index: 0, source: "USER_EXPLICIT", type: "USER_INPUT", content: text })}\n`);
			return bridge.handle({ ...base, hookEventName: "PreInvocation", invocationNum: 0, lastUserInput: text });
		},
		checkpoint() {
			appendFileSync(transcript, `${JSON.stringify({ step_index: 0, source: "SYSTEM", type: "CHECKPOINT", content: "{{ CHECKPOINT 0 }}" })}\n`);
		},
		system(text: string) {
			appendFileSync(transcript, `${JSON.stringify({ step_index: 0, source: "SYSTEM", type: "SYSTEM_MESSAGE", content: text })}\n`);
		},
		event(input: Partial<AgyInput>, bridge: Bridge) {
			return bridge.handle({ ...base, hookEventName: "PreInvocation", ...input });
		},
	};
}

const injected = (output: Record<string, unknown>): string =>
	JSON.stringify(output.injectSteps ?? []);

test("injects once, stays quiet while nothing changes, re-injects after compaction", async () => {
	const repo = staffRepo("mia-test");
	const bridge = new Bridge(env);
	const conv = conversation("c1", repo);

	const first = injected(await conv.user("làm caption", bridge));
	expect(first).toContain("other-staff");
	expect(first).toContain("bài-học-chung-test");
	expect(first).toContain("agy-bridge — hook tự chèn");
	expect(first).toContain("agy --conversation 'c1'");

	const second = injected(await conv.user("tiếp đi", bridge));
	expect(second).not.toContain("other-staff");
	expect(second).not.toContain("bài-học-chung-test");

	conv.checkpoint();
	const third = injected(await conv.user("sau khi nén", bridge));
	expect(third).toContain("other-staff");
	expect(third).toContain("bài-học-chung-test");
});

test("resume after a bridge restart does not repeat what the conversation already has", async () => {
	const repo = staffRepo("mia-test");
	const conv = conversation("c1", repo);
	await conv.user("làm caption", new Bridge(env));
	const resumed = injected(await conv.user("quay lại", new Bridge(env)));
	expect(resumed).not.toContain("agy-bridge — hook tự chèn");
	expect(resumed).not.toContain("bài-học-chung-test");
});

test("two conversations in one Staff repo write two separate journal files", async () => {
	const repo = staffRepo("mia-test");
	const bridge = new Bridge(env);
	await conversation("c1", repo).user("việc thứ nhất của tôi", bridge);
	await conversation("c2", repo).user("việc thứ hai của tôi", bridge);
	const files = readdirSync(join(repo, "journal/sessions")).filter(file => file.endsWith(".md"));
	expect(files.length).toBe(2);
	expect(files.some(file => file.endsWith("-c1.md"))).toBe(true);
	expect(files.some(file => file.endsWith("-c2.md"))).toBe(true);
});

test("sub-agent conversations do not touch Staff memory", async () => {
	const repo = staffRepo("mia-test");
	const conv = conversation("sub1", repo);
	conv.system("[Message] from parent");
	const output = await conv.event({ invocationNum: 0, lastUserInput: "" }, new Bridge(env));
	expect(output).toEqual({});
	expect(existsSync(join(repo, "journal/sessions"))).toBe(false);
});

test("a throwing or hanging hook does not block the other hooks", async () => {
	const repo = staffRepo("mia-test", {
		"0-throws.ts": `export default function (pi) { pi.on("before_agent_start", async () => { throw new Error("boom"); }); }\n`,
		"0-hangs.ts": `export default function (pi) { pi.on("before_agent_start", () => new Promise(() => {})); }\n`,
	});
	const started = Date.now();
	const output = injected(await conversation("c1", repo).user("làm caption", new Bridge(env)));
	expect(Date.now() - started).toBeLessThan(10_000);
	expect(output).toContain("other-staff");
	expect(output).toContain("bài-học-chung-test");
});

test("/chot runs the learning-loop command and sends its user message", async () => {
	const repo = staffRepo("mia-test");
	const output = await conversation("c1", repo).user("/chot", new Bridge(env));
	expect(injected(output)).toContain('"userMessage":"chốt bài học"');
});

test("browser subagents are denied before any hook runs", async () => {
	const repo = staffRepo("mia-test");
	const output = await conversation("c1", repo).event(
		{ hookEventName: "PreToolUse", toolCall: { name: "invoke_subagent", args: { Subagents: [{ TypeName: "browser", Prompt: "mở trang" }] } } },
		new Bridge(env),
	);
	expect(output.decision).toBe("deny");
});

test("installs into agy-only locations are denied with the OMP-side install path", async () => {
	const repo = staffRepo("mia-test");
	const output = await conversation("c1", repo).event(
		{ hookEventName: "PreToolUse", toolCall: { name: "run_command", args: { CommandLine: "agy plugin install foo@bar" } } },
		new Bridge(env),
	);
	expect(output.decision).toBe("deny");
	expect(String(output.reason)).toContain("omp plugin install");
});

test("a write into agy's own MCP config is denied while a shared repo Skill write is allowed", async () => {
	const repo = staffRepo("mia-test");
	const turn = conversation("c1", repo);
	const write = (Path: string) => turn.event({ hookEventName: "PreToolUse", toolCall: { name: "write_file", args: { Path, Content: "x" } } }, new Bridge(env));
	expect((await write(join(env.home, ".gemini/config/mcp_config.json"))).decision).toBe("deny");
	expect((await write(join(repo, ".agents/skills/caption/SKILL.md"))).decision).toBe("allow");
});

test("an input-blocking hook terminates turns until its release command runs", async () => {
	const intel = join(eco, "intel-root");
	mkdirSync(join(intel, ".omp/hooks/pre"), { recursive: true });
	writeFileSync(
		join(intel, ".omp/hooks/pre/lock.ts"),
		`export default function (pi) {
			let locked = true;
			pi.registerCommand("mo-khoa", {
				description: "Mở khóa phiên mẫu",
				handler: async (args, ctx) => {
					locked = false;
					ctx.ui.notify("Đã mở khóa: " + args.trim(), "info");
				},
			});
			pi.on("input", async (e, ctx) => {
				if (!locked) return;
				const text = String(e.text ?? "").trim();
				if (text.startsWith("/mo-khoa ")) return;
				ctx.ui.notify(text === "/mo-khoa" ? "Cần ghi lý do mở khóa." : "Phiên đang tạm khóa; chạy /mo-khoa <lý do>.", "warning");
				return { handled: true };
			});
		}\n`,
	);
	const bridge = new Bridge(env);
	const conv = conversation("lock1", intel);
	const blocked = await conv.user("viết giúp tôi bài post", bridge);
	expect(blocked.terminationBehavior).toBe("terminate");
	expect(injected(blocked)).toContain("Phiên đang tạm khóa");

	const unlocked = await conv.user("/mo-khoa họp gấp", bridge);
	expect(unlocked.terminationBehavior).toBeUndefined();
	expect(injected(unlocked)).toContain("Đã mở khóa");
	const after = await conv.user("viết giúp tôi bài post", bridge);
	expect(after.terminationBehavior).toBeUndefined();
	// Lượt 1 bị chặn nên bảng đổi cú pháp và Session hiện tại vẫn phải được chèn khi mở khóa xong.
	expect(injected({ injectSteps: [...((unlocked.injectSteps as unknown[]) ?? []), ...((after.injectSteps as unknown[]) ?? [])] })).toContain("agy-bridge — hook tự chèn");
});

test("sessionFile normalized to transcript.jsonl and Stop pending messages are remembered once", async () => {
	const repo = staffRepo("mia-test", {
		"0-check.ts": `export default function (pi) {
			pi.on("before_agent_start", async (_e, ctx) => ({ message: { customType: "test.file", content: "file=" + ctx.sessionManager.getSessionFile() } }));
			pi.on("agent_end", async () => { pi.sendMessage({ customType: "test.gate", content: "gate-pending" }); });
		}\n`,
	});
	const bridge = new Bridge(env);
	const conv = conversation("c-file", repo);
	const first = injected(await conv.user("lượt 1", bridge));
	expect(first).toContain("/transcript.jsonl");
	expect(first).not.toContain("/transcript_full.jsonl");

	await conv.event({ hookEventName: "Stop", fullyIdle: true }, bridge);
	const second = injected(await conv.user("lượt 2", bridge));
	expect(second).toContain("gate-pending");
	const branchLines = require("node:fs").readFileSync(join(eco, "brain/c-file/omp-bridge/branch.jsonl"), "utf8").trim().split("\n");
	expect(branchLines.filter((line: string) => line.includes("gate-pending")).length).toBe(1);
});

test("concurrent first events for one conversation load the hooks once", async () => {
	const repo = staffRepo("mia-test", {
		"0-count.ts": `let starts = 0;\nexport default function (pi) { pi.on("session_start", async () => { starts++; }); pi.on("tool_call", async () => ({ block: true, reason: "starts=" + starts })); }\n`,
	});
	const bridge = new Bridge(env);
	const conv = conversation("c1", repo);
	const call = { hookEventName: "PreToolUse", toolCall: { name: "view_file", args: {} } };
	const [a, b] = await Promise.all([conv.event(call, bridge), conv.event(call, bridge)]);
	expect([a.reason, b.reason]).toEqual(["starts=1", "starts=1"]);
});

test("many slow hooks stay inside the event budget so agy gets an answer before its timeout", async () => {
	const hang = `export default function (pi) { pi.on("before_agent_start", () => new Promise(() => {})); }\n`;
	const repo = staffRepo("mia-test", { "0-a.ts": hang, "0-b.ts": hang, "0-c.ts": hang, "0-d.ts": hang });
	const started = Date.now();
	await conversation("c1", repo).user("làm caption", new Bridge({ ...env, eventBudgetMs: 2_500 }));
	expect(Date.now() - started).toBeLessThan(4_000);
});

test("before_agent_start returning { systemPrompt } (e.g. Ponytail) injects as systemMessage without terminating", async () => {
	const repo = staffRepo("ponytail-test", {
		"0-ponytail.ts": `export default function (pi) {
			let mode = "full";
			pi.on("session_start", async (_e, ctx) => { ctx.ui.notify("Ponytail loaded: " + mode, "info"); });
			pi.on("input", async (e) => {
				if (e.text === "stop ponytail") mode = "off";
				else if (e.text === "ultra mode") mode = "ultra";
				else if (e.text === "full mode") mode = "full";
			});
			pi.on("before_agent_start", async () => {
				if (mode === "off") return;
				return { systemPrompt: "PONYTAIL MODE ACTIVE — level: " + mode };
			});
		}\n`,
	});
	const bridge = new Bridge(env);
	const conv = conversation("pt1", repo);

	const turn1 = await conv.user("build mvp", bridge);
	expect(turn1.terminationBehavior).toBeUndefined();
	expect(injected(turn1)).toContain("PONYTAIL MODE ACTIVE — level: full");
	expect(injected(turn1)).not.toContain('"errorMessage"');
	expect(injected(turn1)).not.toContain("Ponytail loaded: full");

	// Turn 2 with unchanged systemPrompt should not duplicate it.
	const turn2 = await conv.user("continue", bridge);
	expect(turn2.terminationBehavior).toBeUndefined();
	expect(injected(turn2)).not.toContain("PONYTAIL MODE ACTIVE");

	// Mode switch injects the new systemPrompt.
	const turn3 = await conv.user("ultra mode", bridge);
	expect(turn3.terminationBehavior).toBeUndefined();
	expect(injected(turn3)).toContain("PONYTAIL MODE ACTIVE — level: ultra");

	// Compaction re-injects active systemPrompt.
	conv.checkpoint();
	const turn4 = await conv.user("after compaction", bridge);
	expect(turn4.terminationBehavior).toBeUndefined();
	expect(injected(turn4)).toContain("PONYTAIL MODE ACTIVE — level: ultra");

	// Turn off then back on re-injects cleanly.
	const turn5 = await conv.user("stop ponytail", bridge);
	expect(turn5.terminationBehavior).toBeUndefined();
	expect(injected(turn5)).not.toContain("PONYTAIL MODE ACTIVE");

	const turn6 = await conv.user("full mode", bridge);
	expect(turn6.terminationBehavior).toBeUndefined();
	expect(injected(turn6)).toContain("PONYTAIL MODE ACTIVE — level: full");
});

test("input-blocking hook still terminates even when Ponytail is loaded and on command without reason", async () => {
	const intel = join(eco, "intel-ponytail");
	mkdirSync(join(intel, ".omp/hooks/pre"), { recursive: true });
	writeFileSync(
		join(intel, ".omp/hooks/pre/0-ponytail.ts"),
		`export default function (pi) {
			pi.on("session_start", async (_e, ctx) => { ctx.ui.notify("Ponytail loaded: full", "info"); });
			pi.on("before_agent_start", async () => ({ systemPrompt: "PONYTAIL MODE ACTIVE — level: full" }));
		}\n`,
	);
	writeFileSync(
		join(intel, ".omp/hooks/pre/1-lock.ts"),
		`export default function (pi) {
			let locked = true;
			pi.registerCommand("mo-khoa", {
				description: "Mở khóa phiên mẫu",
				handler: async (args, ctx) => {
					locked = false;
					ctx.ui.notify("Đã mở khóa: " + args.trim(), "info");
				},
			});
			pi.on("input", async (e, ctx) => {
				if (!locked) return;
				const text = String(e.text ?? "").trim();
				if (text.startsWith("/mo-khoa ")) return;
				ctx.ui.notify(text === "/mo-khoa" ? "Cần ghi lý do mở khóa." : "Phiên đang tạm khóa; chạy /mo-khoa <lý do>.", "warning");
				return { handled: true };
			});
		}\n`,
	);
	const bridge = new Bridge(env);
	const conv = conversation("lock-pt", intel);

	// Normal prompt blocked at input: shows lock warning, not Ponytail info notice.
	const blocked = await conv.user("làm việc khác", bridge);
	expect(blocked.terminationBehavior).toBe("terminate");
	expect(injected(blocked)).toContain("Phiên đang tạm khóa");
	expect(injected(blocked)).not.toContain("Ponytail loaded: full");

	// /mo-khoa without reason is rejected cleanly.
	const badUnlock = await conv.user("/mo-khoa", bridge);
	expect(badUnlock.terminationBehavior).toBe("terminate");
	expect(injected(badUnlock)).toContain("Cần ghi lý do");

	// Valid /mo-khoa releases the lock and allows Ponytail systemPrompt through.
	const unlocked = await conv.user("/mo-khoa việc gấp", bridge);
	expect(unlocked.terminationBehavior).toBeUndefined();
	expect(injected(unlocked)).toContain("PONYTAIL MODE ACTIVE — level: full");
});

test("non-blocking warning notices render via user_markdown without errorMessage or terminate", async () => {
	const repo = staffRepo("warn-test", {
		"0-warn.ts": `export default function (pi) {
			pi.on("session_start", async (_e, ctx) => { ctx.ui.notify("cảnh báo khởi động", "warning"); });
			pi.on("before_agent_start", async () => ({ systemPrompt: ["part-one", "part-two"] }));
		}\n`,
	});
	const output = await conversation("w1", repo).user("xin chào", new Bridge(env));
	expect(output.terminationBehavior).toBeUndefined();
	expect(injected(output)).not.toContain('"errorMessage"');
	expect(injected(output)).toContain('"user_markdown":"cảnh báo khởi động"');
	expect(injected(output)).toContain("part-one\\n\\npart-two");
});
