import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkpointCount, isMainConversation, lastContextTokens, readSteps, userTurnCount } from "./transcript";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "agy-transcript-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function writeTranscript(name: string, steps: (object | string)[]): string {
	const logs = join(dir, ".system_generated", "logs");
	mkdirSync(logs, { recursive: true });
	const path = join(logs, name);
	writeFileSync(path, `${steps.map(step => (typeof step === "string" ? step : JSON.stringify(step))).join("\n")}\n`);
	return path;
}

test("main conversation: counts checkpoints and user turns, skips broken lines", () => {
	const path = writeTranscript("transcript_full.jsonl", [
		{ step_index: 0, source: "USER_EXPLICIT", type: "USER_INPUT", content: "<USER_REQUEST>\nhi\n</USER_REQUEST>" },
		"{not json",
		{ step_index: 1, source: "SYSTEM", type: "CHECKPOINT", content: "{{ CHECKPOINT 0 }}" },
		{ step_index: 2, source: "USER_EXPLICIT", type: "USER_INPUT", content: "again" },
		{ step_index: 3, source: "SYSTEM", type: "CHECKPOINT", content: "{{ CHECKPOINT 1 }}" },
	]);
	const steps = readSteps(path);
	expect(steps.length).toBe(4);
	expect(checkpointCount(steps)).toBe(2);
	expect(userTurnCount(steps)).toBe(2);
	expect(isMainConversation(steps)).toBe(true);
});

test("sub-agent conversation starts with a system message from the parent", () => {
	const path = writeTranscript("transcript_full.jsonl", [
		{ step_index: 0, source: "SYSTEM", type: "SYSTEM_MESSAGE", content: "[Message] from parent" },
		{ step_index: 1, source: "MODEL", type: "PLANNER_RESPONSE", content: null },
	]);
	expect(isMainConversation(readSteps(path))).toBe(false);
});

test("lastContextTokens ignores aborted turns with zero usage", () => {
	const path = writeTranscript("transcript.jsonl", [
		{ step_index: 0, source: "MODEL", type: "PLANNER_RESPONSE", input_tokens: 1000, cache_read_tokens: 500 },
		{ step_index: 1, source: "MODEL", type: "PLANNER_RESPONSE", input_tokens: 0, cache_read_tokens: 0 },
	]);
	expect(lastContextTokens(readSteps(path))).toBe(1500);
});

test("falls back to the sibling transcript when the given one is missing", () => {
	writeTranscript("transcript.jsonl", [{ step_index: 0, source: "USER_EXPLICIT", type: "USER_INPUT" }]);
	const missing = join(dir, ".system_generated", "logs", "transcript_full.jsonl");
	expect(readSteps(missing).length).toBe(1);
	expect(readSteps(join(dir, "nowhere", "transcript.jsonl"))).toEqual([]);
});
