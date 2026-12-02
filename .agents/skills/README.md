# OS Intelligence Skills

`.agents/skills/` là canonical source duy nhất cho procedural skills của OS Intelligence. Codex discover trực tiếp; Oh My Pi hỗ trợ Agents provider nhưng có thể hiển thị Claude adapter do provider precedence; Claude Code dùng symlink theo từng Skill tại `.claude/skills/`. Mọi adapter phải resolve về cùng canonical directory.

## Active skills

- `skill-creator` — package chính thức `anthropics/skills@skill-creator`, dùng để tạo, sửa, đánh giá, benchmark và cải thiện Skill. Provenance/hash ở root `skills-lock.json`; package giữ nguyên `LICENSE.txt` Apache-2.0.
- `pre-compact` — reconcile current-session durable state trước `/compact`; invocation `/skill:pre-compact`.
- `close` — chạy reconciliation core của `pre-compact`, kiểm tra runtime/handoff rồi chuẩn bị `/new` hoặc exit; invocation `/skill:close`.
- `repo-reconcile` — audit toàn bộ repo/history, reconcile current-state information và lập cleanup proposal có destructive approval gate; invocation `/skill:repo-reconcile`.
- `sync-worktrees-from-main` — đưa local `main` vào các eligible worktree mà không merge ngược; invocation `/skill:sync-worktrees-from-main`.
- `merge-worktrees-into-main` — chuẩn bị approved commits rồi integrate completed worktrees tuần tự vào local `main`; invocation `/skill:merge-worktrees-into-main`.
- `sync-main-with-worktrees` — full local reconciliation hai chiều: completed worktrees → `main` → eligible worktrees còn lại; invocation `/skill:sync-main-with-worktrees`.
- `io-map` — khung Input/Output kèm bản đồ Excalidraw sống (`tong-quan.excalidraw`); **chỉ bật khi người dùng yêu cầu cho từng việc** (`/skill:io-map` hoặc nói rõ), hoặc việc đã có bản đồ. Script `scripts/io-map.ts` sinh bản đồ từ mục `## Bản đồ Input/Output` của WORK/WORKSTREAM/job. **Canonical cho cả hệ:** Factory copy nguyên thư mục sang mọi Staff (`skills/io-map/`) và Project (`.agents/skills/io-map/`); sửa ở đây, chạy `bun test 11-factory/shared-runtime`, rồi copy lại. Playbook: [[08-playbook/input-output-map]].
- `learn` — chế độ học chỉ kích hoạt bằng `/skill:learn`; dùng learning map, progressive disclosure, source ingest, topic-level compounding và kết thúc bằng Markdown learning outputs cùng một HTML hub.
- `vibe-coding` — quy trình VibeCoding cho OS Builder (brief → research + brainstorm → PRD → `IMPLEMENTATION_PLAN.md` → UI/UX + Master Prompt OpenDesign → code → `TEST_PLAN.md` → vòng sửa), co giãn theo 3 cấp Sửa nhỏ / Gọn / Đầy đủ và tách rõ vai Builder App Agent ↔ Coordinator. **Canonical cho cả hệ:** Factory copy nguyên thư mục sang mọi repo Builder (`create-app.ts`) và Project (`.agents/skills/vibe-coding/`).

## Bắt buộc khi tạo Skill

1. Tạo Skill mới MUST invoke `skill-creator` trước khi viết. Sửa behavior/trigger hoặc chạy evaluation SHOULD dùng Skill Creator; sửa path/typo/metadata không đổi hành vi chỉ cần focused validation.
2. Dùng conversation hiện có để rút intent, trigger, output và examples; chỉ hỏi gap ảnh hưởng kết quả.
3. Chọn mức eval theo rủi ro:
   - Objective hoặc high-impact: 2–3 realistic prompts, with-skill so với baseline/old version, assertions và evidence.
   - Subjective/creative: human review trên output thật; không ép assertion giả khách quan.
   - Minor wording/path fix: focused smoke; không chạy full benchmark khi hành vi không đổi.
4. Sau methodology của Skill Creator, áp dụng ownership/path/adapter contract bên dưới.
5. Claude-only operation như description optimizer dùng `claude -p` được ghi `unavailable` hoặc `not run` khi không có subscription; không tạo kết quả thay thế giả.

## OS Intelligence integration contract

- Mỗi Skill ở đúng một cấp: `.agents/skills/<skill-name>/SKILL.md`.
- `name` lowercase-kebab-case, khớp tên folder; `description` nói rõ làm gì và khi nào dùng.
- Chỉ dùng frontmatter portable theo Agent Skills trừ khi requirement buộc dùng extension riêng và compatibility đã được ghi rõ.
- `references/`, `scripts/`, `assets/` chỉ tạo khi có nội dung thật; path trong Skill là tương đối từ skill root.
- Mỗi Skill có symlink `.claude/skills/<skill-name>` trỏ tới `../../.agents/skills/<skill-name>`; không copy `SKILL.md`.
- Không tạo mirror `.omp/skills/` hoặc `.codex/skills/`.
- Skill của Staff ở Staff repo. Brand procedure ở Project. Playbook đã có evidence ở `08-playbook/`; Skill MAY tham chiếu nhưng không sao chép làm nguồn thứ hai.
- Skill mới hoặc thay đổi behavior/trigger đáng kể phải được smoke bằng fresh OMP session. Codex/Claude runtime chỉ bắt buộc khi account/provider khả dụng hoặc người dùng yêu cầu; nếu không, kiểm tra static discovery/adapter và ghi `not run`.
- OMP snapshot Skill lúc khởi động; luôn dùng fresh session sau khi cài Skill mới để đánh giá discovery/trigger.

## Upstream và security

- `skill-creator` là upstream package, không sửa trực tiếp. Cập nhật qua package source rồi đối chiếu lock/hash/license và chạy lại smoke. Nếu cần fork, tạo quyết định riêng và giữ notice derivative.
- Skills CLI security scan ngày 2026-10-16: Gen pass, Snyk low risk, Socket cảnh báo LOW tại `eval-viewer/viewer.html` về khả năng DOM XSS/iframe URI nếu dữ liệu review do bên không tin cậy kiểm soát. Chỉ mở viewer với output local/trusted; với HTML/data URI không tin cậy, review inline hoặc kiểm tra/sandbox trước.
- Generated eval workspace/viewer results là evidence tạm; không commit mặc định nếu không có giá trị durable.