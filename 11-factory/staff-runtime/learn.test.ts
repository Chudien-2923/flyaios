import { expect, test } from "bun:test";
import staffLearn, { buildLearnPrompt, needsLearnPolicy } from "./learn";
import { isCloseCommand, isLoggable } from "./learning-loop";

const policy = { type: "custom_message", customType: "ai-os.staff-learn", details: { policyVersion: "0.2.10" } };

test("policy đã publish không bị chèn lại khi resume cùng branch", () => {
  expect(needsLearnPolicy([policy, { type: "message" }])).toBe(false);
  expect(needsLearnPolicy([{ ...policy, customType: "another-extension" }])).toBe(true);
});

test("compact phải nạp lại policy dù lịch sử còn marker của phiên cũ", () => {
  expect(needsLearnPolicy([policy, { type: "compaction" }, { type: "message" }])).toBe(true);
  expect(needsLearnPolicy([policy, { type: "compaction" }, policy])).toBe(false);
});

test("policy cũ không ngăn bản mới được nạp; attempt chưa publish không đổi state", () => {
  const branch = [{ ...policy, details: { policyVersion: "0.2.9" } }];
  expect(needsLearnPolicy(branch)).toBe(true);
  expect(needsLearnPolicy(branch)).toBe(true);
  branch.push(policy);
  expect(needsLearnPolicy(branch)).toBe(false);
});

test("chỉ dẫn do adapter sinh không bị ghi thành lời người dùng nguyên văn", () => {
  expect(isLoggable(buildLearnPrompt("sources/quy trình bàn giao.md"))).toBe(false);
  expect(isLoggable("Tôi muốn học cách bàn giao này")).toBe(true);
});

test("/learn về quy trình chốt bài học không kích hoạt luồng chốt memory", () => {
  expect(isCloseCommand(buildLearnPrompt("học quy trình chốt bài học"))).toBe(false);
  expect(isCloseCommand("/skill:learn tài liệu chốt bài học")).toBe(false);
});

test("before_agent_start bắt được /learn nằm sau vỏ bao Orca (lượt 1 và lượt 2+) và mở quyền Coordinator", async () => {
  let startHandler: ((event: { prompt?: string; reason?: string }, ctx: any) => Promise<any>) | undefined;
  staffLearn({
    on(name: string, fn: any) {
      if (name === "before_agent_start") startHandler = fn;
    },
    getCommands: () => [],
    registerCommand() {},
    sendUserMessage() {},
  } as any);
  expect(startHandler).toBeDefined();

  const branch: any[] = [];
  const ctx = {
    cwd: process.cwd(),
    agent: { kind: "main" },
    hasUI: false,
    ui: { notify() {} },
    isIdle: () => true,
    sessionManager: { getBranch: () => branch },
  };

  const turn1Learn = [
    "You are working inside Orca, a multi-agent IDE. You are a dispatched worker.",
    "=== CLI COMMANDS ===",
    "cmd",
    "---",
    "",
    "=== TASK ===",
    "/learn đúc skill copycat-carousel (Coordinator đã duyệt tường minh)",
  ].join("\n");
  const r1 = await startHandler!({ prompt: turn1Learn }, ctx);
  expect(r1?.message?.details?.policyVersion).toBe("0.2.10");
  expect(r1.message.content).toContain("Coordinator");
  expect(r1.message.content).toContain("agy-bridge/sync.ts");
  expect(r1.message.content).toContain("tự commit local hẹp");
  expect(r1.message.content).toContain("copycat-carousel");
  branch.push({ type: "custom_message", ...r1.message });

  const turn2Normal = "──── From: RUN:R1 (run:r1) (status) ────\nSubject: Tiếp tục\nLàm tiếp bài C02\n\n[Reply: orca orchestration reply --id m1]";
  const r2 = await startHandler!({ prompt: turn2Normal }, ctx);
  expect(r2).toBeUndefined();

  const turn3MailLearn = "──── From: RUN:R1 (run:r1) (status) ────\nSubject: Đúc skill\n/learn cập nhật skill copycat-carousel từ bài C02\n\n[Reply: orca orchestration reply --id m2]";
  const r3 = await startHandler!({ prompt: turn3MailLearn }, ctx);
  expect(r3?.message?.content).toContain("copycat-carousel");
  expect(r3?.message?.content).toContain("skill://skill-creator");
  expect(r3?.message?.content).toContain("tự commit local hẹp");
});
