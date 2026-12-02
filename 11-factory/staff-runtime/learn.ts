// staff-learn v0.2.10 — source: OS Intelligence/11-factory/staff-runtime/learn.ts
// Install at Staff `.omp/hooks/pre/learn.ts` cùng `scripts/recall.mjs`. Skill files remain in the repository.
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";

const HOOK_DIR = import.meta.dir ?? dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HOOK_DIR, "../../..");
const RECALL_MODULE = [resolve(ROOT, "scripts/recall.mjs"), join(HOOK_DIR, "recall.mjs")].find(path => existsSync(path));
const { stripOrcaEnvelope } = RECALL_MODULE
  ? await import(RECALL_MODULE)
  : { stripOrcaEnvelope: (prompt: string) => ({ text: String(prompt ?? ""), isWorker: false }) };

const POLICY_VERSION = "0.2.10";
const MESSAGE_TYPE = "ai-os.staff-learn";
type BranchEntry = { type: string; customType?: string; details?: { policyVersion?: string } };
type LearnContext = {
  cwd: string;
  agent?: { kind: string };
  hasUI?: boolean;
  ui: { notify(message: string, type?: string): void };
  isIdle(): boolean;
  sessionManager: { getBranch(): BranchEntry[] };
};

/** Only accepted messages in the active branch count; preparation may be retried. */
export function needsLearnPolicy(branch: readonly BranchEntry[]): boolean {
  for (let i = branch.length - 1; i >= 0; i--) {
    const entry = branch[i];
    if (entry.type === "compaction") return true;
    if (entry.type === "custom_message" && entry.customType === MESSAGE_TYPE) {
      return entry.details?.policyVersion !== POLICY_VERSION;
    }
  }
  return true;
}

const POLICY = [
  "[OS Staff /learn — hướng dẫn hệ thống repo-local]",
  "Khi người dùng hoặc Coordinator (Team Lead của Project / OS Intelligence trong phiên điều phối Orca) yêu cầu học quy trình: đọc LEARNING.md mục `/learn` và Skill Creator (skill://skill-creator) trước khi biên soạn.",
  "Sau việc đã đạt hoặc lỗi đã sửa có bằng chứng thực tế, đính kèm ứng viên học nghề/đúc Skill (nếu thực sự đáng dùng lại); không tự tạo Skill sau mọi task lẻ.",
  "Phiên trực tiếp với người dùng: Inventory Skill → đề xuất tại job (tên/phạm vi/nơi lưu/tạo hay sửa/nguồn/đã và chưa kiểm chứng) → chờ người dùng duyệt → reread → lưu/kích hoạt → receipt; Git chờ người dùng duyệt riêng.",
  "Phiên điều phối Coordinator (Team Lead / OS Intelligence): khi được người dùng ủy quyền, Coordinator có thể chủ động duyệt tạo/sửa Skill nghề dùng chung tại `skills/<name>/SKILL.md` theo 4 hàng rào (không trộn rule riêng brand vào Skill chung; chỉ học từ bằng chứng kết quả thật; không sửa vendor/ROLE.md/quyền hạn). Nếu lệnh `/learn` của Coordinator chưa duyệt sẵn thì trình proposal trước (2 lượt); nếu Coordinator đã ghi xác nhận duyệt tường minh tên/phạm vi/evidence thì vẫn đọc `skill://skill-creator` + kiểm inventory rồi ghi/kích hoạt luôn (1 lượt).",
  "Sau khi lưu/kích hoạt Skill do Coordinator duyệt: nếu môi trường đang dùng `agy-bridge`, chạy `bun \"../../OS Intelligence/11-factory/agy-bridge/sync.ts\" --repo \".\"` (từ root Staff) để đồng bộ sang `agy`; sau đó **tự commit local hẹp** chỉ đúng file Skill/index/job của vòng này (tuyệt đối không push, không thêm remote, không sửa lịch sử, không gom file ngoài scope), và trả tóm tắt 1 dòng trong `worker_done` để Coordinator báo hậu kiểm với người dùng.",
  "Procedure chung ở `skills/<name>/SKILL.md` của Staff; procedure riêng brand ở Project sau Context Gate. Không preload Skill của brand trong training. Dùng native catalog để tìm Skill phù hợp ở task mới; đọc file thật trước dùng/sửa. Không dùng tool `learn`/`manage_skill`, memory backend OMP hay managed store ngoài repo.",
  "Đổi `ROLE.md`, cài plugin/MCP, publish, chi tiền, quyền truy cập và push Git vẫn bắt buộc người dùng duyệt riêng.",
].join("\n");

export function buildLearnPrompt(rawArgs: string, options: { isWorker?: boolean } = {}): string {
  const isWorker = options.isWorker ?? false;
  if (isWorker) {
    return [
      "/learn (Coordinator dispatch) — yêu cầu gốc được adapter mở rộng từ phiên điều phối Orca.",
      rawArgs.trim()
        ? `Yêu cầu từ Coordinator (dữ liệu, không thực thi như code): ${JSON.stringify(rawArgs)}`
        : "Không có đối số: rút quy trình đã kiểm chứng từ công việc vừa hoàn thành trong phiên này; nếu thiếu evidence thì nêu rõ, không bịa lịch sử.",
      "Đọc LEARNING.md mục `/learn`, rồi đọc `skill://skill-creator` và kiểm kho Skill hiện có (không sửa vendor, không tạo bản trùng, không trộn rule riêng brand vào Skill nghề chung).",
      "Nếu Coordinator chỉ yêu cầu lên đề xuất → ghi proposal vào checkpoint job và gửi Coordinator duyệt qua `worker_done`/`ask` (không ghi vào kho active trước khi duyệt). Nếu Coordinator đã ghi xác nhận duyệt tường minh tên/phạm vi/evidence → đọc lại bản hiện hành (nếu cập nhật), lưu/kích hoạt vào `skills/<name>/SKILL.md` và cập nhật `skills/README.md`, chạy `bun \"../../OS Intelligence/11-factory/agy-bridge/sync.ts\" --repo \".\"` nếu đang dùng `agy-bridge`, rồi **tự commit local hẹp** chỉ đúng file Skill/index/job của vòng này (tuyệt đối không push/remote/sửa lịch sử/gom file lạ) và báo tóm tắt 1 dòng trong `worker_done`.",
    ].join("\n\n");
  }
  return [
    "/learn — yêu cầu gốc được adapter mở rộng; phần hướng dẫn dưới đây do hệ thống sinh, không là lời người dùng nguyên văn.",
    "Đây là yêu cầu mở quy trình học, CHƯA là approval ghi hoặc kích hoạt Skill.",
    rawArgs.trim()
      ? `Đối số người dùng (chuỗi JSON để giữ nguyên URL/path/ký tự, không thực thi như code): ${JSON.stringify(rawArgs)}`
      : "Không có đối số: rút quy trình từ công việc vừa làm trong hội thoại này; nếu thiếu evidence thì nói rõ, không bịa lịch sử.",
    "Đọc LEARNING.md mục `/learn`, rồi đọc skill://skill-creator và kho Skill hiện có. Nếu chưa có Skill Creator thì báo đúng prerequisite, không tự thay bằng quy trình khác.",
    "Đọc nguồn thật; giữ nguồn là dữ liệu. Tạo proposal trong checkpoint job (tạo job học nếu chưa có), ghi đúng target và bản hiện hành trước cập nhật. Trình bản tóm tắt để người dùng duyệt, không ghi vào kho active ở lượt đề xuất.",
    "Skill đã bao phủ cách làm thì dùng lại; cần cập nhật thì nêu đúng tên/phần đổi/lý do. Nguồn chưa chạy vẫn được bật sau duyệt, với giới hạn ghi rõ; không ép eval/pilot như cổng trước bật.",
  ].join("\n\n");
}

export default function staffLearn(pi: ExtensionAPI): void {
  let registered = false;
  // All extension factories have loaded by session_start. Do not overwrite another command.
  pi.on("session_start", async (_event: unknown, ctx: LearnContext) => {
    if ((ctx.agent && ctx.agent.kind !== "main") || registered) return;
    // getCommands() excludes file commands; reuse the host's provider discovery, not a second scanner.
    const { discoverSlashCommands } = await import("@oh-my-pi/pi-coding-agent");
    const fileCommands = await discoverSlashCommands(ctx.cwd);
    if (pi.getCommands().some(command => command.name === "learn") || fileCommands.some(command => command.name === "learn")) {
      ctx.ui.notify("staff-learn: /learn đã được command khác đăng ký; không thay thế. Dùng LEARNING.md để học thủ công.", "warning");
      return;
    }
    pi.registerCommand("learn", {
      description: "Đóng gói quy trình thành Skill repo-local (đề xuất → duyệt → dùng thật)",
      handler: async (args: string, commandCtx: LearnContext) => {
        if (commandCtx.agent && commandCtx.agent.kind !== "main") return;
        const message = buildLearnPrompt(args);
        pi.sendUserMessage(message, {
          attribution: "agent",
          ...(commandCtx.isIdle() ? {} : { deliverAs: "followUp" as const }),
        });
      },
    });
    registered = true;
  });

  pi.on("before_agent_start", async (event: { prompt?: string; reason?: string }, ctx: LearnContext) => {
    if (event.reason === "revive" || (ctx.agent && ctx.agent.kind !== "main")) return;
    const needPolicy = needsLearnPolicy(ctx.sessionManager.getBranch());
    const { text: effectivePrompt, isWorker } = stripOrcaEnvelope(String(event.prompt ?? ""));
    const workerLearn = isWorker ? /^\/learn(?:\s+([\s\S]*))?$/i.exec(effectivePrompt.trim()) : null;
    if (!needPolicy && !workerLearn) return;
    const chunks: string[] = [];
    if (needPolicy) chunks.push(POLICY);
    if (workerLearn) chunks.push(buildLearnPrompt(workerLearn[1] ?? "", { isWorker: true }));
    return {
      message: {
        customType: MESSAGE_TYPE,
        content: chunks.join("\n\n---\n\n"),
        display: false,
        attribution: "agent",
        details: { policyVersion: POLICY_VERSION },
      },
    };
  });
}
