import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendBranch, loadBranch, loadMeta, saveMeta } from "./state";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "agy-state-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("empty conversation has no branch and default meta", () => {
	expect(loadBranch(dir)).toEqual([]);
	expect(loadMeta(dir)).toEqual({ checkpoints: 0, started: false, turns: 0 });
});

test("append keeps order across calls", () => {
	appendBranch(dir, [{ type: "message", message: { role: "user" }, timestamp: "t1" }]);
	appendBranch(dir, [
		{ type: "custom_message", customType: "a", content: "x", details: { hash: "1" }, timestamp: "t2" },
		{ type: "compaction", timestamp: "t3" },
	]);
	expect(loadBranch(dir).map(entry => entry.type)).toEqual(["message", "custom_message", "compaction"]);
	expect(loadBranch(dir)[1].details).toEqual({ hash: "1" });
});

test("meta round-trips", () => {
	saveMeta(dir, { checkpoints: 2, started: true, turns: 3, lastUserInput: "/chot" });
	expect(loadMeta(dir)).toEqual({ checkpoints: 2, started: true, turns: 3, lastUserInput: "/chot" });
});
