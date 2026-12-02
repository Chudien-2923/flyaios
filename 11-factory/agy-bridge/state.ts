// agy-bridge — trạng thái một conversation agy, lưu ngoài repo tại `<artifactDirectoryPath>/omp-bridge/`.
// `branch.jsonl` đóng vai session branch của OMP (hook OMP đọc lại những gì đã chèn); `meta.json` giữ con trỏ của bridge.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type BranchEntry = {
	type: "message" | "custom_message" | "compaction";
	customType?: string;
	content?: string;
	details?: unknown;
	timestamp: string;
	message?: { role: "user" | "assistant"; content?: string };
};

export type Meta = {
	/** Số CHECKPOINT đã thấy; tăng lên nghĩa là agy vừa nén context. */
	checkpoints: number;
	/** Đã phát `session_start` cho conversation này. */
	started: boolean;
	/** Số lượt người dùng đã xử lý. */
	turns: number;
	lastUserInput?: string;
};

const DIR = "omp-bridge";

export function loadBranch(artifactDir: string): BranchEntry[] {
	const file = join(artifactDir, DIR, "branch.jsonl");
	if (!existsSync(file)) return [];
	const entries: BranchEntry[] = [];
	for (const raw of readFileSync(file, "utf8").split("\n")) {
		if (!raw.trim()) continue;
		try {
			entries.push(JSON.parse(raw));
		} catch {
			// Bỏ dòng hỏng, giữ phần còn lại.
		}
	}
	return entries;
}

export function appendBranch(artifactDir: string, entries: BranchEntry[]): void {
	if (!entries.length) return;
	mkdirSync(join(artifactDir, DIR), { recursive: true });
	appendFileSync(join(artifactDir, DIR, "branch.jsonl"), entries.map(entry => `${JSON.stringify(entry)}\n`).join(""));
}

export function loadMeta(artifactDir: string): Meta {
	const file = join(artifactDir, DIR, "meta.json");
	const fallback: Meta = { checkpoints: 0, started: false, turns: 0 };
	if (!existsSync(file)) return fallback;
	try {
		return { ...fallback, ...JSON.parse(readFileSync(file, "utf8")) };
	} catch {
		return fallback;
	}
}

export function saveMeta(artifactDir: string, meta: Meta): void {
	mkdirSync(join(artifactDir, DIR), { recursive: true });
	writeFileSync(join(artifactDir, DIR, "meta.json"), JSON.stringify(meta));
}
