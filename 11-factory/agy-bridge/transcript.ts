// agy-bridge — đọc transcript của Antigravity CLI (`<brain>/<id>/.system_generated/logs/transcript*.jsonl`).
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

export type Step = {
	step_index: number;
	type: string;
	source?: string;
	content?: unknown;
	input_tokens?: number;
	cache_read_tokens?: number;
};

/** Payload hook trỏ `transcript_full.jsonl`; có phiên chỉ có `transcript.jsonl`. Dòng hỏng bị bỏ qua. */
export function readSteps(transcriptPath: string): Step[] {
	const sibling = join(dirname(transcriptPath), basename(transcriptPath) === "transcript.jsonl" ? "transcript_full.jsonl" : "transcript.jsonl");
	const path = existsSync(transcriptPath) ? transcriptPath : existsSync(sibling) ? sibling : undefined;
	if (!path) return [];
	const steps: Step[] = [];
	for (const raw of readFileSync(path, "utf8").split("\n")) {
		if (!raw.trim()) continue;
		try {
			const step = JSON.parse(raw);
			if (step && typeof step === "object" && typeof step.type === "string") steps.push(step);
		} catch {
			// Dòng đang ghi dở hoặc hỏng.
		}
	}
	return steps;
}

/** Mỗi lần agy nén context (tự động hoặc `/compact`) ghi một bước CHECKPOINT. */
export function checkpointCount(steps: Step[]): number {
	return steps.filter(step => step.type === "CHECKPOINT").length;
}

export function userTurnCount(steps: Step[]): number {
	return steps.filter(step => step.type === "USER_INPUT" && step.source === "USER_EXPLICIT").length;
}

/** Sub-agent mở đầu bằng tin hệ thống từ agent cha, không có lượt người dùng. */
export function isMainConversation(steps: Step[]): boolean {
	return userTurnCount(steps) > 0;
}

/** Context hiện tại = input + cacheRead của lượt model cuối có usage khác 0 (lượt bị hủy ghi 0). */
export function lastContextTokens(steps: Step[]): number | undefined {
	for (let i = steps.length - 1; i >= 0; i--) {
		const step = steps[i];
		if (step.type !== "PLANNER_RESPONSE") continue;
		const total = (step.input_tokens ?? 0) + (step.cache_read_tokens ?? 0);
		if (total > 0) return total;
	}
	return undefined;
}
