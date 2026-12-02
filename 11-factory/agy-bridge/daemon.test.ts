import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let root: string;
let env: Record<string, string>;
beforeAll(() => {
	root = mkdtempSync(join(tmpdir(), "agy-daemon-"));
	mkdirSync(join(root, "home"));
	mkdirSync(join(root, "repo/.omp/hooks/pre"), { recursive: true });
	writeFileSync(
		join(root, "repo/.omp/hooks/pre/count.ts"),
		`let calls = 0;\nexport default function (pi) { pi.on("tool_call", async () => { calls++; return calls >= 2 ? { block: true, reason: "call " + calls } : undefined; }); }\n`,
	);
	writeFileSync(
		join(root, "repo/.omp/hooks/pre/big.ts"),
		`export default function (pi) { pi.on("before_agent_start", async () => ({ message: { customType: "big", content: "Bài học dài ".repeat(20000) + "HẾT" } })); }\n`,
	);
	env = { ...process.env, AGY_BRIDGE_HOME: join(root, "home"), AGY_BRIDGE_STATE_DIR: join(root, "state"), AGY_BRIDGE_IDLE_MS: "3000" } as Record<string, string>;
});
afterAll(async () => {
	await Bun.sleep(4_000); // daemon tự thoát khi rảnh
	rmSync(root, { recursive: true, force: true });
});

async function hook(input: object): Promise<Record<string, unknown>> {
	const proc = Bun.spawn(["bun", join(import.meta.dir, "hook.ts")], { stdin: "pipe", stdout: "pipe", env });
	proc.stdin.write(JSON.stringify(input));
	proc.stdin.end();
	return JSON.parse(await new Response(proc.stdout).text());
}

test("a large injection (200 KB) comes back whole through the daemon", async () => {
	const logs = join(root, "brain/big/.system_generated/logs");
	mkdirSync(logs, { recursive: true });
	writeFileSync(join(logs, "transcript_full.jsonl"), `${JSON.stringify({ step_index: 0, source: "USER_EXPLICIT", type: "USER_INPUT", content: "x" })}\n`);
	const output = await hook({
		hookEventName: "PreInvocation",
		conversationId: "big",
		cwd: join(root, "repo"),
		transcriptPath: join(logs, "transcript_full.jsonl"),
		artifactDirectoryPath: join(root, "brain/big"),
		invocationNum: 0,
		lastUserInput: "x",
	});
	expect(JSON.stringify(output)).toContain("HẾT");
}, 20_000);

test("a large request payload (50 KB prompt) reaches the daemon without hanging on the 8 KB unix socket buffer", async () => {
	const logs = join(root, "brain/big-req/.system_generated/logs");
	mkdirSync(logs, { recursive: true });
	const longPrompt = "Đoạn handoff dài ".repeat(3000);
	writeFileSync(join(logs, "transcript_full.jsonl"), `${JSON.stringify({ step_index: 0, source: "USER_EXPLICIT", type: "USER_INPUT", content: longPrompt })}\n`);
	const started = Date.now();
	const output = await hook({
		hookEventName: "PreInvocation",
		conversationId: "big-req",
		cwd: join(root, "repo"),
		transcriptPath: join(logs, "transcript_full.jsonl"),
		artifactDirectoryPath: join(root, "brain/big-req"),
		invocationNum: 0,
		lastUserInput: longPrompt,
	});
	expect(Date.now() - started).toBeLessThan(3_000);
	expect(JSON.stringify(output)).toContain("HẾT");
}, 10_000);

test("hook state survives between agy events through the daemon", async () => {
	const base = {
		hookEventName: "PreToolUse",
		conversationId: "d1",
		cwd: join(root, "repo"),
		transcriptPath: join(root, "brain/d1/.system_generated/logs/transcript_full.jsonl"),
		artifactDirectoryPath: join(root, "brain/d1"),
		toolCall: { name: "view_file", args: { AbsolutePath: "/x" } },
	};
	expect(await hook(base)).toEqual({ decision: "allow" });
	// Lần gọi thứ hai chạy ở tiến trình hook khác; bộ đếm của hook chỉ còn nếu daemon giữ module sống.
	expect(await hook(base)).toEqual({ decision: "deny", reason: "call 2" });
	expect(existsSync(join(root, "state/daemon.sock"))).toBe(true);
}, 20_000);

test("broken input still yields a safe answer", async () => {
	const proc = Bun.spawn(["bun", join(import.meta.dir, "hook.ts")], { stdin: "pipe", stdout: "pipe", env });
	proc.stdin.write("{not json");
	proc.stdin.end();
	expect(await new Response(proc.stdout).text()).toBe("{}");
});

test("a daemon that stops answering gives a safe answer in time and is not replaced", async () => {
	mkdirSync(join(root, "slow/.omp/hooks/pre"), { recursive: true });
	writeFileSync(join(root, "slow/.omp/hooks/pre/hang.ts"), `export default function (pi) { pi.on("tool_call", () => new Promise(() => {})); }\n`);
	const started = Date.now();
	const proc = Bun.spawn(["bun", join(import.meta.dir, "hook.ts")], { stdin: "pipe", stdout: "pipe", env: { ...env, AGY_BRIDGE_CLIENT_TIMEOUT_MS: "1500" } });
	proc.stdin.write(
		JSON.stringify({
			hookEventName: "PreToolUse",
			conversationId: "slow1",
			cwd: join(root, "slow"),
			transcriptPath: join(root, "brain/slow1/t.jsonl"),
			artifactDirectoryPath: join(root, "brain/slow1"),
			toolCall: { name: "view_file", args: {} },
		}),
	);
	proc.stdin.end();
	expect(JSON.parse(await new Response(proc.stdout).text())).toEqual({ decision: "allow" });
	expect(Date.now() - started).toBeLessThan(5_000);
	const starts = readFileSync(join(root, "state/daemon.log"), "utf8").split("\n").filter(line => line.includes("daemon started"));
	expect(starts.length).toBe(1);
}, 20_000);
