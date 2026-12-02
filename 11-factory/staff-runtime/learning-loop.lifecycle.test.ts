import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

type Message = { customType: string; content: string; details: { memoryHash?: string; recalled: string[]; injected: string[]; lessons: Record<string, string> } };
type Entry = { type: string; message?: { role: string }; customType?: string; content?: string; details?: Message["details"]; data?: unknown };
type Context = { agent: { kind: string }; hasUI: boolean; ui: { notify: (message: string) => void }; sessionManager: { getBranch: () => Entry[]; getSessionId: () => string } };
type Handler = (event: { prompt?: string }, ctx: Context) => Promise<{ message: Message } | undefined>;
type ToolHandler = (event: { toolName: string; input: unknown; isError?: boolean }, ctx: Context) => Promise<{ block?: boolean; reason?: string; additionalContext?: string } | undefined>;
let root: string;
let handler: Handler;
let end: (event: object, ctx: Context) => Promise<void>;
let toolCall: ToolHandler;
let toolResult: ToolHandler;
let turnEnd: (event: object, ctx: Context) => Promise<void>;
/** Phiên đang chạy: `appendEntry` của OMP ghi vào phiên hiện tại. */
let active: Entry[] = [];
const warnings: string[] = [];

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "ll-lifecycle-"));
  for (const dir of [".omp/hooks/pre", "memory", "knowledge", "scripts"]) mkdirSync(join(root, dir), { recursive: true });
  const modulePath = join(root, ".omp/hooks/pre/learning-loop.ts");
  copyFileSync(join(import.meta.dir, "learning-loop.ts"), modulePath);
  copyFileSync(join(import.meta.dir, "recall.mjs"), join(root, "scripts/recall.mjs"));
  writeFileSync(join(root, "MEMORY.md"), "# Memory\n- current-general\n");
  writeFileSync(join(root, ".omp/learning-loop.json"), '{"brands":[]}');
  writeFileSync(join(root, "memory/captions.md"), "---\ntitle: Captions\naliases: caption\n---\n- current-caption\n");
  writeFileSync(join(root, "knowledge/render.md"), "## Render CLI\nRender cli codec h264.\n## Render tutorial\nRender cli remotion video.\n## Render troubleshooting\nRender cli codec troubleshooting.\n");
  // The temporary installed module path is runtime-selected; loading it exercises production ROOT resolution.
  const { default: setup } = await import(modulePath);
  warnings.length = 0;
  setup({
    on(name: string, fn: Handler & ToolHandler) {
      if (name === "before_agent_start") handler = fn;
      else if (name === "agent_end") end = fn;
      else if (name === "tool_call") toolCall = fn;
      else if (name === "tool_result") toolResult = fn;
      else if (name === "turn_end") turnEnd = fn;
    },
    registerCommand() {},
    appendEntry(customType: string, data: unknown) { active.push({ type: "custom", customType, data }); },
  });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function session(id: string, branch: Entry[] = []) {
  const ctx: Context = { agent: { kind: "main" }, hasUI: true, ui: { notify: text => warnings.push(text) }, sessionManager: { getBranch: () => branch, getSessionId: () => id } };
  return {
    branch, ctx,
    async turn(prompt: string) {
      active = branch;
      branch.push({ type: "message", message: { role: "user" } });
      const result = await handler({ prompt }, ctx);
      if (result) branch.push({ type: "custom_message", ...result.message });
      return result?.message;
    },
    async bash(command: string) {
      active = branch;
      return toolCall({ toolName: "bash", input: { command } }, ctx);
    },
    async endTurn() {
      active = branch;
      await turnEnd({}, ctx);
    },
  };
}

test("resume không nạp thêm section kém hơn chỉ vì hai section tốt đã nạp", async () => {
  const first = session("session-11111111");
  const loaded = await first.turn("render cli codec h264");
  expect(loaded!.details.recalled).toHaveLength(2);
  const resumed = session("session-11111111", JSON.parse(JSON.stringify(first.branch)));
  const again = await resumed.turn("render cli codec h264");
  expect(again?.details.recalled ?? loaded!.details.recalled).toEqual(loaded!.details.recalled);
});

test("phiên mới nạp riêng; compaction nạp lại đúng bài học và recall", async () => {
  const first = session("session-11111111");
  const loaded = await first.turn("caption render cli codec h264");
  const second = session("session-22222222");
  expect((await second.turn("caption render cli codec h264"))!.content).toContain("current-caption");
  first.branch.push({ type: "compaction" });
  const afterCompact = await first.turn("caption render cli codec h264");
  expect(afterCompact!.content).toContain("current-general");
  expect(afterCompact!.content).toContain("current-caption");
  expect(afterCompact!.details.recalled).toEqual(loaded!.details.recalled);
});

test("attempt không publish không làm mất lần nạp sau hoặc ghi trùng lời người dùng", async () => {
  const current = session("session-11111111");
  current.branch.push({ type: "message", message: { role: "user" } });
  const discarded = await handler({ prompt: "caption" }, current.ctx);
  const published = await handler({ prompt: "caption" }, current.ctx);
  expect(published!.message.details).toEqual(discarded!.message.details);
  expect(published!.message.content).toContain("current-caption");
  const path = readdirSync(join(root, "journal/sessions")).find(name => name.endsWith(".md"))!;
  expect(readFileSync(join(root, "journal/sessions", path), "utf8").match(/— caption /g)).toHaveLength(1);
});

test("hai phiên giữ journal riêng khi cùng file bài học đổi", async () => {
  const a = session("session-11111111");
  const b = session("session-22222222");
  await a.turn("alpha caption"); await b.turn("beta caption");
  writeFileSync(join(root, "MEMORY.md"), "# Memory\n- current-general\n- updated-general\n");
  await Promise.all([end({}, a.ctx), end({}, b.ctx)]);
  const logs = readdirSync(join(root, "journal/sessions")).filter(name => name.endsWith(".md"));
  expect(logs).toHaveLength(2);
  const la = readFileSync(join(root, "journal/sessions", logs.find(name => name.includes("11111111"))!), "utf8");
  const lb = readFileSync(join(root, "journal/sessions", logs.find(name => name.includes("22222222"))!), "utf8");
  expect(la).toContain("alpha caption"); expect(la).not.toContain("beta caption");
  expect(lb).toContain("beta caption"); expect(lb).not.toContain("alpha caption");
  for (const log of [la, lb]) expect(log.match(/MEMORY.md: 2 → 3 dòng/g)).toHaveLength(1);
  expect(warnings).toEqual([]);
});

test("xóa hoặc làm rỗng MEMORY đã nạp phải thu hồi bản cũ", async () => {
  const current = session("session-11111111");
  await current.turn("caption");
  writeFileSync(join(root, "MEMORY.md"), "");
  const empty = await current.turn("tiếp tục");
  expect(empty!.content).not.toContain("current-general");
  expect(empty!.content).toContain("Không còn bài học có hiệu lực");
  rmSync(join(root, "memory/captions.md"));
  const deleted = await current.turn("tiếp tục");
  expect(deleted!.content).toContain("KHÔNG CÒN HIỆU LỰC");
  expect(deleted!.content).toContain("current-caption");
  expect(deleted!.details.lessons).toEqual({});
});

const HEYGEN = '---\ntitle: HyperFrames\naliases: heygen\n---\n- 2026-11-18 · HeyGen chỉ dùng kho miễn phí · khi: cần nhạc nền; gọi HeyGen (heygen, music) · nguồn: "a"\n';

test("lệnh bash liên quan bị dừng; mọi lệnh liên quan cùng lượt cũng dừng; hết lượt mới tính đã giao; tin nhắn kế không giao lại", async () => {
  writeFileSync(join(root, "memory/hyperframes.md"), HEYGEN);
  const current = session("session-11111111");
  await current.turn("dựng video SaaS");
  const first = await current.bash("npx hyperframes heygen music search");
  expect(first?.block).toBe(true);
  expect(first?.reason).toContain("HeyGen chỉ dùng kho miễn phí");
  expect((await current.bash("heygen music generate --credits 10"))?.block).toBe(true);
  expect(await toolCall({ toolName: "read", input: { path: "heygen music" } }, current.ctx)).toBeUndefined();
  await current.endTurn();
  expect(await current.bash("npx hyperframes heygen music search")).toBeUndefined();
  expect((await current.turn("tìm nhạc nền heygen music khác"))?.content ?? "").not.toContain("HeyGen chỉ dùng kho miễn phí");
});

test("bài học giao qua lệnh được ghi vào phiên: compaction rồi tin nhắn thường vẫn giao lại", async () => {
  writeFileSync(join(root, "memory/hyperframes.md"), HEYGEN);
  const current = session("session-11111111");
  await current.turn("dựng video SaaS");
  await current.bash("npx hyperframes heygen music search");
  await current.endTurn();
  await current.turn("tiếp tục");
  current.branch.push({ type: "compaction" });
  const after = await current.turn("tiếp tục");
  expect(after!.content).toContain("HeyGen chỉ dùng kho miễn phí");
  expect(after!.details.injected.some(reason => reason.startsWith("giao lại sau compaction"))).toBe(true);
  expect(await current.bash("npx hyperframes heygen music search")).toBeUndefined();
});

test("dòng giao qua lệnh bị xóa: thu hồi đúng một lần; khôi phục thì giao lại khi lệnh liên quan chạy", async () => {
  writeFileSync(join(root, "memory/hyperframes.md"), HEYGEN);
  const current = session("session-11111111");
  await current.turn("dựng video SaaS");
  await current.bash("npx hyperframes heygen music search");
  await current.endTurn();
  writeFileSync(join(root, "memory/hyperframes.md"), "---\ntitle: HyperFrames\n---\n");
  expect((await current.turn("tiếp tục"))!.content).toContain("KHÔNG CÒN HIỆU LỰC");
  expect((await current.turn("tiếp tục"))?.content ?? "").not.toContain("KHÔNG CÒN HIỆU LỰC");
  writeFileSync(join(root, "memory/hyperframes.md"), HEYGEN);
  expect((await current.bash("npx hyperframes heygen music search"))?.block).toBe(true);
});

test("dòng chờ giao lại sau compaction đã bị sửa: giao bản mới thay thế", async () => {
  writeFileSync(join(root, "memory/hyperframes.md"), HEYGEN);
  const current = session("session-11111111");
  await current.turn("heygen");
  current.branch.push({ type: "compaction" });
  writeFileSync(join(root, "memory/hyperframes.md"), HEYGEN.replace("kho miễn phí", "kho miễn phí, không mua gói"));
  const after = await current.turn("tiếp tục");
  expect(after!.content).toContain("không mua gói");
});

test("file chủ đề đọc lỗi tạm thời không làm thu hồi bài học đã giao", async () => {
  writeFileSync(join(root, "memory/hyperframes.md"), HEYGEN);
  const current = session("session-11111111");
  const first = await current.turn("heygen");
  rmSync(join(root, "memory/hyperframes.md"));
  mkdirSync(join(root, "memory/hyperframes.md"));
  const broken = await current.turn("tiếp tục");
  expect(broken?.content ?? "").not.toContain("KHÔNG CÒN HIỆU LỰC");
  expect(broken?.details.lessons ?? first!.details.lessons).toEqual(first!.details.lessons);
});

test("đọc cả sổ lỗi sau compaction không làm mất dòng chờ giao lại", async () => {
  writeFileSync(join(root, "memory/hyperframes.md"), HEYGEN);
  const current = session("session-11111111");
  await current.turn("heygen");
  current.branch.push({ type: "compaction" });
  rmSync(join(root, "memory"), { recursive: true });
  writeFileSync(join(root, "memory"), "không phải thư mục");
  await current.turn("tiếp tục");
  rmSync(join(root, "memory"));
  mkdirSync(join(root, "memory"));
  writeFileSync(join(root, "memory/hyperframes.md"), HEYGEN);
  expect((await current.turn("tiếp tục"))!.content).toContain("HeyGen chỉ dùng kho miễn phí");
});

test("ghi/sửa file thành công mới đưa bài học vào lượt kế; tool lỗi hoặc lỗi đọc sổ không chặn", async () => {
  writeFileSync(join(root, "memory/hyperframes.md"), '---\ntitle: HyperFrames\n---\n- 2026-11-18 · HeyGen chỉ dùng kho miễn phí · khi: cần nhạc nền; gọi HeyGen (heygen, music) · nguồn: "a"\n');
  const current = session("session-11111111");
  active = current.branch;
  const write = { toolName: "write", input: { path: "scene.html", content: "<audio data-src=\"heygen music bed\">" } };
  expect(await toolCall(write, current.ctx)).toBeUndefined();
  expect(await toolResult({ ...write, isError: true }, current.ctx)).toBeUndefined();
  expect((await toolResult(write, current.ctx))?.additionalContext).toContain("HeyGen chỉ dùng kho miễn phí");
  await current.endTurn();
  expect(await toolResult(write, current.ctx)).toBeUndefined();
  const broken = { ...current.ctx, sessionManager: { getBranch: () => { throw new Error("hỏng"); }, getSessionId: () => "x" } };
  expect(await toolCall({ toolName: "bash", input: { command: "heygen music" } }, broken)).toBeUndefined();
});

test("file knowledge bị xóa không còn được tìm ở phiên mới", async () => {
  await session("session-11111111").turn("render cli codec h264");
  rmSync(join(root, "knowledge/render.md"));
  const result = await session("session-22222222").turn("render cli codec h264");
  expect(result!.details.recalled).toEqual([]);
  expect(result!.content).not.toContain("codec h264");
});

test("config brand hỏng không được biến thành danh sách brand rỗng để recall", async () => {
  writeFileSync(join(root, "knowledge/private.md"), "## Render CLI\nBrandMau SECRET render cli codec h264.");
  for (const config of ['{ invalid', '{"brands":[{"id":"brand-mau","file":"x.md","keywords":"brandmau"}]}']) {
    writeFileSync(join(root, ".omp/learning-loop.json"), config);
    const result = await session("session-11111111").turn("render cli codec h264");
    expect(result!.content).toContain("current-general");
    expect(result!.content).not.toContain("SECRET");
    expect(result!.details.recalled).toEqual([]);
  }
});

test("khôi phục phiên bản tài liệu A sau B phải nạp lại A", async () => {
  const file = join(root, "knowledge/render.md");
  const original = "## Render CLI\nrestored-A render cli codec h264.";
  const current = session("session-11111111");
  writeFileSync(file, original);
  expect((await current.turn("render cli codec h264"))!.content).toContain("restored-A");
  writeFileSync(file, "## Render CLI\nrestored-B-updated render cli codec h264.");
  expect((await current.turn("render cli codec h264"))!.content).toContain("restored-B-updated");
  writeFileSync(file, original);
  expect((await current.turn("render cli codec h264"))!.content).toContain("restored-A");
});

test("symlink tới journal không được đưa lời thô vào recall; link hỏng không làm mất kho còn lại", async () => {
  mkdirSync(join(root, "journal/sessions"), { recursive: true });
  const journal = join(root, "journal/sessions/private.md");
  writeFileSync(journal, "## Render CLI codec h264\nRAW_SECRET render cli codec h264.");
  symlinkSync(journal, join(root, "knowledge/raw.md"));
  symlinkSync(join(root, "does-not-exist.md"), join(root, "knowledge/broken.md"));
  const result = await session("session-11111111").turn("render cli codec h264");
  expect(result!.content).not.toContain("RAW_SECRET");
  expect(result!.details.recalled.some(id => id.startsWith("knowledge/render.md#"))).toBe(true);
});

test("hai UUID trùng tám ký tự cuối không chia sẻ journal hoặc dedupe", async () => {
  await session("11111111-1111-4111-8111-0000deadbeef").turn("caption");
  await session("22222222-2222-4222-8222-0000deadbeef").turn("caption");
  const logs = readdirSync(join(root, "journal/sessions")).filter(name => name.endsWith(".md"));
  expect(logs).toHaveLength(2);
  for (const log of logs) expect(readFileSync(join(root, "journal/sessions", log), "utf8").match(/— caption /g)).toHaveLength(1);
});

test("sau compact câu tiếp tục không nhắc keyword vẫn nhận lại chủ đề đã nạp", async () => {
  const current = session("session-11111111");
  await current.turn("caption");
  current.branch.push({ type: "compaction" });
  expect((await current.turn("tiếp tục"))!.content).toContain("current-caption");
});

test("config hỏng trong lượt không được làm mất lịch sử sửa MEMORY", async () => {
  writeFileSync(join(root, "brand.md"), "- brand lesson\n");
  writeFileSync(join(root, ".omp/learning-loop.json"), '{"brands":[{"id":"t","keywords":["brandmau"],"file":"brand.md"}]}');
  const current = session("session-11111111");
  await current.turn("caption");
  writeFileSync(join(root, ".omp/learning-loop.json"), "{ invalid");
  writeFileSync(join(root, "MEMORY.md"), "# Memory\n- current-general\n- extra\n");
  await end({}, current.ctx);
  const log = readdirSync(join(root, "journal/sessions")).find(name => name.endsWith(".md"))!;
  const text = readFileSync(join(root, "journal/sessions", log), "utf8");
  expect(text).toContain("MEMORY.md: 2 → 3 dòng");
  expect(text).not.toContain("brand.md: bị xóa");
});

test("nhắc brand chèn sổ feedback kèm hướng dẫn ghi ngay và rule đã chốt trong `context`; file context đổi thì chèn lại", async () => {
  mkdirSync(join(root, "p/brand/formats"), { recursive: true });
  writeFileSync(join(root, "p/brand/feedback.md"), "# Sổ feedback\n\n## Đang chờ thêm\n\n## Feedback chờ tổng hợp\n");
  writeFileSync(join(root, "p/brand/guidelines.md"), "- caption-khong-vien\n");
  writeFileSync(join(root, "p/brand/formats/video.md"), "- outro-black-fade\n");
  writeFileSync(
    join(root, ".omp/learning-loop.json"),
    '{"brands":[{"id":"t","keywords":["brandmau"],"file":"p/brand/feedback.md","context":["p/brand/guidelines.md","p/brand/formats/video.md"]}]}',
  );
  const current = session("session-11111111");
  const first = (await current.turn("dựng video brandmau voice off"))!.content;
  expect(first).toContain("Feedback chờ tổng hợp");
  expect(first).toContain("GHI NGAY");
  expect(first).toContain("caption-khong-vien");
  expect(first).toContain("outro-black-fade");
  expect(first).not.toContain("pending-rules");
  expect(first).not.toContain("OS Intelligence");
  expect((await current.turn("brandmau tiếp"))?.content ?? "").not.toContain("caption-khong-vien");
  writeFileSync(join(root, "p/brand/formats/video.md"), "- outro-moi\n");
  const changed = (await current.turn("tiếp tục"))!.content;
  expect(changed).toContain("outro-moi");
  expect(changed).not.toContain("caption-khong-vien");
});

test("phiên worker Orca: bóc preamble khi ghi log, khôi phục recall có cô lập Project jobs/, tắt nhắc stale, và /chot chỉ xét đúng phiên hiện tại", async () => {
  mkdirSync(join(root, "jobs"), { recursive: true });
  mkdirSync(join(root, "journal/sessions"), { recursive: true });
  writeFileSync(
    join(root, "jobs/alpha-c01.md"),
    "# Copy Pilot C01\n- **Project ID:** `brand-alpha`\n## Slide copycat\nQuy chuẩn slide copycat carousel instagram và caption cho brand-alpha.\n",
  );
  writeFileSync(
    join(root, "jobs/beta-sport.md"),
    "# Copy Sport\n- **Project ID:** `brand-beta`\n## Slide copycat\nQuy chuẩn slide copycat carousel instagram và caption.\n",
  );
  const oldTime = new Date(Date.now() - 8 * 3_600_000).toISOString();
  writeFileSync(
    join(root, "journal/sessions/2026-11-28-other-project.md"),
    `---\nstatus: open\nstarted: ${oldTime}\nlast: ${oldTime}\n---\n# Buổi cũ\n\n## Lời người dùng (nguyên văn)\n- 10:00 — sửa copy BrandBeta\n\n## Kết quả chốt\n`,
  );

  const preamble = [
    "You are working inside Orca, a multi-agent IDE. You are a dispatched worker.",
    "Your coordinator's Orca session ID is: orca_session_id:coord-alpha",
    "=== CLI COMMANDS ===",
    "orca orchestration send --from a --type worker_done ".repeat(70),
    "---",
    "",
    "=== TASK ===",
    "Dự án brand-alpha: kiểm tra slide copycat carousel instagram và caption.",
  ].join("\n");

  const worker = session("worker-alpha-1");
  const turn1 = (await worker.turn(preamble))!.content;
  expect(turn1).toContain("current-caption");
  expect(turn1).toContain("jobs/alpha-c01.md");
  expect(turn1).not.toContain("jobs/beta-sport.md");
  expect(turn1).not.toContain("buổi làm việc trước chưa chốt");

  const workerLogFile = readdirSync(join(root, "journal/sessions")).find(name => name.includes("worker-alpha-1"))!;
  const workerLog = readFileSync(join(root, "journal/sessions", workerLogFile), "utf8");
  expect(workerLog).toContain("Dự án brand-alpha: kiểm tra slide copycat");
  expect(workerLog).not.toContain("You are working inside Orca");

  const turn2Mail = [
    "──── From: RUN:RUN_ALPHA (run:run_alpha) (status) ────",
    "Subject: Chốt bài học",
    "/chot duyệt bài học 1: luôn giữ trần chữ slide copycat",
    "",
    "[Reply: orca orchestration reply --id msg_99]",
  ].join("\n");
  const turn2 = (await worker.turn(turn2Mail))!.content;
  expect(turn2).toContain("Coordinator");
  expect(turn2).toContain("tự commit local hẹp");
  expect(turn2).toContain(workerLogFile);
  expect(turn2).not.toContain("2026-11-28-other-project.md");
  expect(turn2).not.toContain("buổi làm việc trước chưa chốt");

  // Nếu người dùng tự resume phiên worker và nhắn trực tiếp (không có vỏ bao Orca), isWorker trở về false → quay lại nhắc stale như phiên trực tiếp.
  const turn3Direct = (await worker.turn("xin chào"))!.content;
  expect(turn3Direct).toContain("buổi làm việc trước chưa chốt");
  expect(turn3Direct).toContain("2026-11-28-other-project.md");
});

test("fresh worker nhận thẳng /chot không có nhật ký lượt trước vẫn chèn chỉ dẫn chốt hợp lệ cho Coordinator", async () => {
  const preamble = [
    "You are working inside Orca, a multi-agent IDE. You are a dispatched worker.",
    "=== CLI COMMANDS ===",
    "cmd",
    "---",
    "",
    "=== TASK ===",
    "/chot",
  ].join("\n");
  const fresh = session("worker-fresh-chot");
  const res = (await fresh.turn(preamble))!.content;
  expect(res).toContain("Coordinator");
  expect(res).toContain("chưa có nhật ký lượt trước");
  expect(res).toContain("tự commit local hẹp");
});
