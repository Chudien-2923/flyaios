// agy-bridge — phần bridge tự chèn thêm (không thuộc hook OMP nào): bảng đổi cú pháp OMP → agy, quy tắc cài đặt phía OMP,
// `Session hiện tại` lấy thẳng từ payload agy, và sổ session agy cho `freshness`/`close`/`pre-compact`.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const BRIDGE_TYPE = "ai-os.agy-bridge";

export function syntaxTable(): string {
	return [
		"[agy-bridge — hook tự chèn]",
		"",
		"Phiên này chạy bằng Antigravity CLI (agy). Skill, AGENTS.md và tài liệu trong hệ sinh thái viết theo cú pháp Oh My Pi (OMP); đọc theo bảng sau, không sửa file nguồn để đổi cú pháp:",
		"- `skill://<tên>` hoặc `skill://<tên>/<file>` → đọc `SKILL.md` (hoặc file đó) trong thư mục của Skill `<tên>` (danh sách Skill có sẵn trong context).",
		"- `/skill:<tên>` → `/<tên>`.",
		"- Tool `task` / sub-agent của OMP → `invoke_subagent`. Tool `todo` → task artifact (`write_file` kèm `ArtifactMetadata`). Tool `ask` → `ask_question`.",
		"- `read`/`edit`/`write`/`bash`/`grep`/`find` → `read_file`/`edit_file`/`write_file`/`run_command` (hoặc `view_file`/`replace_file_content`/`write_to_file`/`grep_search`/`find_by_name`).",
		"- OMP `archive`, agent `seance`, `history://` → `orca search --query \"…\" --agent omp|antigravity --fresh --json`.",
		"- `local://<tên>` là scratch của phiên OMP → dùng file trong thư mục artifact của conversation này.",
		"- Đoạn `[… — hook tự chèn]` trong context do hook hệ thống (qua agy-bridge) chèn, như trên OMP.",
		"",
		installRule(),
	].join("\n");
}

/** Một nguồn cho quy tắc cài đặt: chèn đầu phiên agy và làm lý do khi `PreToolUse` chặn cài kiểu agy. */
export function installRule(): string {
	return [
		"Cài Skill/plugin/MCP (kể cả khi người dùng chỉ đưa link): luôn cài phía OMP. OMP là nguồn duy nhất, agy-bridge tự đồng bộ sang agy; OMP không đọc chỗ cài riêng của agy. Không dùng `agy plugin install|import|link`, `agy mcp add`, không ghi vào thư mục Skill/plugin/MCP của agy (`~/.gemini/…`, `.agents/plugins`) hay file bridge sinh (`.agents/skills.json`, `.agents/mcp_config.json`, `.agents/omp-bridge/`).",
		"- Plugin: repo có `.claude-plugin/marketplace.json` hoặc `.omp-plugin/marketplace.json` → `omp plugin marketplace add <owner/repo|URL>` rồi `omp plugin install <plugin>@<marketplace>` (thêm `--scope project` nếu chỉ dùng cho repo hiện tại); gói npm/git → `omp plugin install <gói>` (luôn scope user, OMP bỏ qua `--scope`). Plugin có MCP đi kèm (`.mcp.json`): khai báo thêm server đó ở file MCP của OMP bên dưới để cả hai harness cùng nhận.",
		"- Skill (repo chỉ có `SKILL.md`): clone/chép thư mục Skill vào `~/.agents/skills/<tên>` (mọi repo), `<repo>/.agents/skills/<tên>` (một repo Intelligence/Project) hoặc `skills/<tên>` của repo Staff. Dùng Skills CLI (`npx skills add`) thì không chọn agent `antigravity*`, không `-g` mà thiếu `-a`.",
		"- MCP: thêm server vào `mcpServers` của `~/.omp/agent/mcp.json` (mọi repo) hoặc `<repo>/.omp/mcp.json` (một repo).",
		`- Xong chạy \`bun "${join(import.meta.dir, "sync.ts")}" --all\` (repo ngoài FlyAIOS: \`--repo <đường dẫn repo>\`), báo người dùng mở conversation mới (OMP lẫn agy chỉ nhận đồ mới ở phiên mới). MCP đăng nhập OAuth phải đăng nhập riêng ở từng harness: hướng dẫn người dùng tự làm.`,
		"- Thứ chỉ agy có (không có bản cho OMP): báo người dùng; bridge chặn agent cài kiểu agy, nên khi người dùng duyệt thì đưa lệnh `agy …` để người dùng tự chạy trong terminal.",
	].join("\n");
}

export type SessionInput = { conversationId: string; transcriptPath: string; cwd: string };

export function sessionNotice(input: SessionInput): string {
	return [
		"[agy-bridge — Session hiện tại]",
		"Metadata do runtime agy cung cấp cho mục `Session hiện tại` (dùng nguyên văn, không tìm qua Orca):",
		`- Transcript JSONL: \`${join(dirname(input.transcriptPath), "transcript.jsonl")}\``,
		`- Lệnh resume: \`agy --conversation '${input.conversationId}'\``,
	].join("\n");
}

/** Ghi mỗi conversation agy một lần vào `<stateDir>/sessions.jsonl` (Orca không ghi `cwd` cho phiên agy). */
export function recordSession(stateDir: string, input: SessionInput, now: Date): void {
	const file = join(stateDir, "sessions.jsonl");
	if (existsSync(file) && readFileSync(file, "utf8").includes(`"conversationId":"${input.conversationId}"`)) return;
	mkdirSync(stateDir, { recursive: true });
	const transcript = join(dirname(input.transcriptPath), "transcript.jsonl");
	appendFileSync(file, `${JSON.stringify({ conversationId: input.conversationId, cwd: input.cwd, started: now.toISOString(), transcript })}\n`);
}
