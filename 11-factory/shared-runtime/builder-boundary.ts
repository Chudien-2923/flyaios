// builder-boundary v0.1.0 — source: OS Intelligence/11-factory/shared-runtime/builder-boundary.ts
// Hook OMP cho coordinator (OS Intelligence, Team Lead của Project): sau khi `write`/`edit` thành công vào file mang tên
// PRD / IMPLEMENTATION_PLAN / TEST_PLAN / Master Prompt OpenDesign nằm ngoài repo app `OS Builder/<app>`, chèn lời nhắc
// vào lượt kế rằng nội dung đó thuộc Builder App Agent (Skill `vibe-coding`). Không chặn; mỗi path nhắc một lần mỗi session.
// Cài: Intelligence re-export tại `.omp/hooks/pre/builder-boundary.ts`; Project copy nguyên file vào cùng đích.
import { existsSync } from "node:fs";
import { basename, join, resolve, sep } from "node:path";
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";

/** Tên file (bỏ đuôi) là một artifact sản phẩm của Builder. */
const ARTIFACT = /(?:^|[-_ .])(?:prd|implementation[-_ ]?plan|test[-_ ]?plan|master[-_ ]?prompt|opendesign[-_ ]?prompt)(?:[-_ .]|$)/i;
/** Header file của tool `edit` hashline: `[path#TAG]` đầu dòng. */
const EDIT_HEADER = /^\[([^\]\n#]+)#[0-9A-Fa-f]{4}\]/gm;

export function isBuilderArtifact(path: string): boolean {
	const name = basename(path).replace(/\.[^.]+$/, "");
	return ARTIFACT.test(name);
}

/** Path tuyệt đối mà tool vừa ghi; `edit` có thể chạm nhiều file. */
export function targetPaths(toolName: string, input: unknown, cwd: string): string[] {
	if (!input || typeof input !== "object") return [];
	const record = input as Record<string, unknown>;
	if (toolName === "write") return typeof record.path === "string" ? [resolve(cwd, record.path)] : [];
	if (toolName !== "edit" || typeof record.input !== "string") return [];
	return [...record.input.matchAll(EDIT_HEADER)].map(match => resolve(cwd, match[1].trim()));
}

/** Trong repo app khi path nằm dưới `OS Builder/`, hoặc dưới `OS Worktree/<tên>/` mà `OS Builder/<tên>` tồn tại. */
export function isInsideBuilder(path: string): boolean {
	const parts = path.split(sep);
	if (parts.includes("OS Builder")) return true;
	const at = parts.indexOf("OS Worktree");
	if (at < 0 || !parts[at + 1]) return false;
	return existsSync(join(parts.slice(0, at).join(sep) || sep, "OS Builder", parts[at + 1]));
}

/** Mẫu file của Skill (`skills/` hoặc `.agents/skills/`) không phải artifact của app nào. */
export function needsReminder(path: string): boolean {
	return isBuilderArtifact(path) && !path.split(sep).includes("skills") && !isInsideBuilder(path);
}

export function formatReminder(paths: string[]): string {
	return [
		"[builder-boundary — hook tự chèn, không phải lời người dùng]",
		`Vừa ghi file mang tên artifact sản phẩm ngoài repo app: ${paths.map(p => `\`${p}\``).join(", ")}.`,
		"PRD, IMPLEMENTATION_PLAN, TEST_PLAN, Master Prompt OpenDesign và spec task do Builder App Agent viết trong repo `OS Builder/<app>` (Skill `vibe-coding`, `references/coordinator.md`). Nếu đây là bản nội dung bạn tự soạn: chuyển brief/lời người dùng cho Builder qua Orca, để file này chỉ còn locator. Nếu đây chỉ là locator hoặc ghi chú điều phối: tiếp tục, không cần làm gì.",
	].join("\n");
}

// ---------------------------------------------------------------- wiring OMP

type HookContext = { agent?: { kind: string }; cwd?: string; sessionManager: { getSessionId(): string } };
type ToolResultEvent = { toolName: string; input: unknown; isError?: boolean };

export default function builderBoundary(pi: ExtensionAPI): void {
	const reminded = new Map<string, Set<string>>();
	pi.on("tool_result", async (event: ToolResultEvent, ctx: HookContext) => {
		if (ctx.agent && ctx.agent.kind !== "main") return;
		if ((event.toolName !== "write" && event.toolName !== "edit") || event.isError) return;
		try {
			const session = ctx.sessionManager.getSessionId();
			const seen = reminded.get(session) ?? new Set<string>();
			const fresh = targetPaths(event.toolName, event.input, ctx.cwd ?? process.cwd()).filter(p => needsReminder(p) && !seen.has(p));
			if (!fresh.length) return;
			for (const p of fresh) seen.add(p);
			reminded.set(session, seen);
			return { additionalContext: formatReminder(fresh) };
		} catch {
			// Lỗi nhắc không bao giờ được làm hỏng kết quả tool.
		}
	});
}
