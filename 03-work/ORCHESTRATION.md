# Điều phối worker

Đọc khi một yêu cầu cần giao Staff, Project hoặc Builder App Agent, hoặc phối hợp worker; brainstorming/tra cứu nhỏ không tự dispatch.

**Nguồn duy nhất** cho quy tắc điều phối. [[USER]] giữ preference của người dùng; [[09-knowledge/index]] giữ bài học và evidence; log/WORK giữ lịch sử. Thay đổi quy tắc thì sửa tại đây, không chép sang nơi khác.

## Single front door & điều phối Builder

- Người dùng làm việc với **OS Intelligence** hoặc **Team Lead** của Project. Không yêu cầu người dùng vào repo Staff/Builder hay tự quản lý Agent con khi đã giao điều phối.
- OS Intelligence giữ vai trò coordinator cấp hệ sinh thái; **Team Lead** tại mỗi OS Project trực tiếp điều phối và huấn luyện Staff cho dự án của mình.
- **App Builder do OS Intelligence hoặc Team Lead điều phối:** đọc Skill `vibe-coding` (`references/coordinator.md`) trước khi kickoff. Builder App Agent trong repo app viết `docs/PRD.md`, `IMPLEMENTATION_PLAN.md`, UX, `docs/opendesign/MASTER_PROMPT.md`, code và `TEST_PLAN.md`; coordinator chỉ giao bước qua Orca, chuyển câu hỏi/câu trả lời nguyên ý giữa Builder và người dùng, review evidence tại cổng G1–G4, báo tiến độ từ `IMPLEMENTATION_PLAN.md`; không soạn PRD/plan/prompt/spec task hay giữ bản PRD thứ hai trong WORK/WORKSTREAM. Cấp quy trình co giãn Sửa nhỏ / Gọn / Đầy đủ theo độ phức tạp app. Hook `builder-boundary` nhắc khi coordinator ghi file kiểu PRD/plan/prompt ngoài repo app. Không áp chế độ này khi người dùng chọn trực tiếp vibe coding. Contract ownership tại [[11-factory/specs/os-builder-app-starter-spec#1. Mục đích và ownership]].

## Staff routing

- Danh sách Staff đang hoạt động lấy theo nguồn duy nhất [[11-factory/catalog]] (mục `## Staff`); không duy trì bản liệt kê thứ hai dễ lệch tại đây.
- Khi có đầu việc cần chuyên môn và tư duy chuyên biệt của một vai trò, tra [[11-factory/catalog]] và spawn đúng Staff phù hợp tại **workspace repo của Staff đó** (kèm Project ID và locator workstream nếu gắn Project để đi qua Project Context Gate). Nếu trong `OS Staff` không có vai trò phù hợp, làm việc như bình thường hoặc hỏi người dùng trước khi đề xuất tạo Staff mới.

## Trước khi giao

- Chọn đúng WORK; giữ yêu cầu gốc/feedback quan trọng, outcome, target workspace/files, scope training hay Project, ownership, constraints và acceptance quan sát được.
- Project/Builder-bound assignment phải có owner repo, ID, workstream hoặc app locator và acceptance; Staff vẫn chạy Project Context Gate. Training không tự nạp brand.
- Dùng **Progressive Context Gate**: `Read first` cho minimum sufficient context, `Read if needed` cho dependency có thể phát sinh, `Do not preload` cho history/docs/scope không liên quan. Không dán toàn Intelligence hoặc dữ liệu cá nhân không cần thiết.
- Task prompt là outcome contract, không là implementation script. Worker phải biết đích đến, checkpoint hiện tại, nguồn phải đọc, phần mình sở hữu, boundary không được vượt và cách chứng minh completion. Chỉ khóa thứ tự/cách làm khi đó là business/security invariant hoặc correction có evidence.
- Bounded task dùng một đoạn ngắn; task phức tạp/rủi ro cao dùng sáu semantics: Outcome/Target, Current checkpoint, Context locators, Ownership, Hard boundaries và Observable acceptance. Chuẩn hóa ý nghĩa, không bắt điền filler.
- **Follow-up chỉ gửi delta:** khi worker đã mang context (cùng Dispatch hoặc follow-up gửi qua `orca orchestration send --to dispatch:<id>`), spec chỉ gồm `Target`, `Delta` (state/feedback/defect mới và boundary nào thay đổi) và `Acceptance`; ghi “ownership/boundary giữ như Dispatch trước” thay vì chép lại. Full contract chỉ dành cho fresh worker hoặc khi owner/boundary đổi.
- Không lặp lifecycle preamble, system rules hoặc toàn bộ source-of-truth vào Task spec.
- Viết Task spec bằng ngôn ngữ người dùng đọc và audit được; giữ nguyên thuật ngữ chuẩn, tên field, path, lệnh, ID và trích dẫn nguyên văn.

## Worker topology

- Mỗi coherent slice mặc định có một implementation owner; không chia nhiều editor chỉ vì có thể tách file.
- Chỉ parallel implementation khi ba điều kiện đều rõ trước dispatch: ownership không giao nhau, interface contract xác định được và verification boundary độc lập. Thiếu một điều kiện thì owner làm tuần tự.
- Read-only research/review có thể parallel và gửi bounded findings cho implementation owner. Shared config, schema, package, plan và source-of-truth mặc định thuộc integration owner.

## Model và context routing

- Harness mặc định của worker là Oh My Pi (OMP). Nếu người dùng cài cầu nối tùy chọn `11-factory/agy-bridge/` và yêu cầu worker Antigravity CLI (`--agent antigravity`), worker `agy` chạy cùng hook, Skill, plugin, MCP của OMP và giữ nguyên contract Dispatch/receipt; context đọc từ `PLANNER_RESPONSE` cuối có usage trong `transcript.jsonl` của conversation đó.
- Chọn model theo rủi ro hoặc chỉ định của người dùng trong [[USER]]: model mạnh cho implementation/high-risk judgment; model rẻ hơn cho bounded read-only research, reconciliation hoặc documentation khi chất lượng đã được kiểm chứng trên task thật. Launch phải chỉ định `--model` tường minh; kiểm tra model effective, không khẳng định chỉ từ requested args.
- Giữ cùng model trong một feedback loop để bảo toàn reasoning/cache; đổi model tại natural gate bằng fresh worker, không đổi giữa vòng correction.
- Context window là giới hạn, không phải mục tiêu dùng hết. Khi provider có long-context pricing tier, đặt ngưỡng trần/autocompact theo từng model ở phía an toàn trước tier đó và kiểm tra catalog/runtime hiện hành; không copy ngưỡng cũ như hằng số.
- Bounded task thường xuyên chạm compact là tín hiệu review scope, preload, tool loop và lifecycle. Compact giữ file/runtime authority nhưng có thể làm nghèo nuance chỉ có trong conversation.

## Launch và placement

- Dùng Orca thật. Tải guide khớp phiên bản (`orca skills get orchestration`) và kiểm `orca status --json` trước khi dispatch; lệnh chép trong note không phải API bất biến.
- Mỗi luồng supervised có Run; mỗi attempt có Task/Dispatch authority. Address worker bằng Dispatch theo guide; terminal title hoặc ID cũ không cấp authority.
- Worker phải đặt trong đúng Orca workspace của repo đích (với folder workspace: `--worktree "path:<absolute-target-root>"`). Không tạo worker dưới `OS Intelligence` rồi bù bằng `--cwd` sang repo đích.
- Mỗi `worker-start` truyền `--task-title "<tên mô tả>"` phân biệt owner và outcome; không dùng runtime ID làm title. Runtime chưa hiển thị title thì đổi tên terminal theo guide.

## Theo dõi và nghiệm thu

- Durable enqueue không chứng minh worker đã đọc; heartbeat không là completion; timeout/mất kết nối không chứng minh failure. Worker báo done phải khớp active Dispatch và output/evidence phải mở được.
- Worker hỏi: coordinator trả lời ngay trên Dispatch đó nếu đã có context; chỉ hỏi người dùng khi thiếu quyết định hoặc dữ liệu thật.
- Output sáng tạo (video/motion/design): tiêu chí nghiệm thu gồm feedback gu người dùng đã nói cho loại output tương tự; video phải xem chuyển động và nghe âm thanh, không duyệt bằng ảnh tĩnh hay chỉ số QA. Chi tiết: [[09-knowledge/creative-output-acceptance]].

### Verification ownership

- Implementation owner chạy affected behavior tests cùng integration/full-suite/typecheck/build/migration smoke mà plan yêu cầu; ghi exact command/result, limitation và gate chưa đạt.
- Coordinator mở output/evidence thật, review boundary rủi ro và chạy changed-path smoke độc lập cho behavioral change. Không mặc định lặp toàn bộ suite chỉ để tái tạo cùng kết quả.
- Coordinator full-rerun tại natural slice gate, schema/transaction/security hoặc production/provider boundary, sau correction ảnh hưởng rộng, hay khi evidence thiếu/đáng ngờ. Research/docs kiểm tra nguồn, claim và artifact tương ứng.

### Natural Gate Receipt

- Mỗi accepted slice/subsystem gate có một current durable receipt; runtime giữ attempt history, không tạo receipt cho mọi Dispatch.
- Worker draft/update cùng receipt trong feedback loop. Coordinator chỉ accept sau khi evidence mở được, changed-path smoke đạt, blocker/non-claim đầy đủ và next locator đủ để tiếp quản.
- Receipt giữ Outcome, Implemented, Contracts/invariants, Evidence, Open blockers/non-claims, Next context (`Read first`/`Read if needed`/`Do not preload`) và Next ownership. Không paste log, chronological tool activity, source-of-truth hoặc reasoning đã superseded.

## Continuity và vòng đời worker

Lý do và scenario: [[09-knowledge/worker-context-continuity]].

- **Reuse trong feedback loop:** feedback, input, câu hỏi hoặc correction của cùng task không phải task độc lập. Gửi tiếp vào đúng mạch bằng `orca orchestration send --to dispatch:<dispatch_id>` thay vì mở worker mới.
- **Fresh tại natural gate:** slice/subsystem đã nghiệm thu và có receipt đủ tiếp quản thì slice mới có thể dùng fresh worker. Với chuỗi deliverable nhỏ, mỗi deliverable được người dùng duyệt là một natural gate.
- **Đo context tại gate:** tại mỗi natural gate, xem context hiện tại của worker (input + cache của lượt assistant cuối có usage) trong transcript OMP (hoặc `transcript.jsonl` nếu worker là `agy`). Nếu đã vượt ngưỡng long-context pricing tier của model đang dùng, deliverable kế tiếp dùng fresh worker với receipt; dưới ngưỡng thì giữ mạch để nối tiếp.
- **Recover, không duplicate:** timeout hoặc trạng thái chưa xác minh không chứng minh worker đã thoát; kiểm tra assignment cũ, inspect/recover theo guide trước khi thay.
- **Chỉ tạo worker mới khi có lý do thực:** lát cắt độc lập hoặc đã qua natural gate; worker cũ xác nhận không thể phục hồi; owner/workspace/quyền/chuyên môn không còn đúng; context cũ xung đột với rủi ro nêu được; hoặc người dùng yêu cầu. Thay worker thì ghi lý do trong WORK; “có feedback mới” tự nó không phải lý do.

### Nối mạch, Auto-release và `keep-open`

Orca CLI hiện hành tự đóng worker sau khi `worker_done` (~2 phút) và bỏ `worker-retain`:

- **Nối mạch ở mọi trạng thái bằng `send`:** Dùng `orca orchestration send --to dispatch:<dispatch_id> --subject "<chủ đề>" --body "<nội dung>"` để gửi feedback vòng sửa hoặc lệnh chốt học (`/chot` / `/learn`). Lệnh chạy được ở mọi trạng thái: worker đang mở sẽ nhận sau lượt hiện tại; worker đã xong/tự đóng sẽ tự được Orca mở lại đúng mạch làm việc đó dưới dạng follow-up Task và báo lại bằng `worker_done`.
- **Chỉ dùng `--keep-open` / `worker-keep-open` khi người dùng muốn xem/chat trực tiếp:** Truyền `--keep-open` lúc `worker-start` hoặc chạy `orca orchestration worker-keep-open --dispatch <dispatch_id>` khi cần giữ tab mở. Nếu không cần xem trực tiếp, cứ để Orca tự đóng sạch và dùng `send --to dispatch:<dispatch_id>` khi cần gọi tiếp.
- **Kiểm dọn tài nguyên:** Chỉ gọi `orca orchestration worker-release --dispatch <dispatch_id>` khi `worker-list` báo cần giải phóng thủ công; không dùng `terminal close` hay `orchestration reset` để bù. Trước khi kết thúc đợt điều phối lớn, kiểm `worker-list --run <run_id> --terminal-state reclaimable --json` rỗng.

## Boundary khi làm việc xuyên repo

Lý do: [[09-knowledge/cross-repo-ownership-routing]].

- Xác định owner trước khi sửa file: Intelligence, Staff, Project hay Builder app. Được đọc repo đích để hiểu brief, định tuyến và review; quyền filesystem không chuyển ownership.
- Direct cross-repo edit chỉ dành cho thay đổi nhỏ, cơ học, rủi ro thấp, không cần judgment chuyên môn (typo/path/metadata, đồng bộ fact đã chốt). Task nhiều bước, nhiều artifact, source-of-truth lớn hoặc learning riêng là owned task, giao Agent repo đích qua supervised Orca. Không chắc thì coi là owned task.
- Builder app implementation chỉ nằm trong standalone app repo dưới `OS Builder`; Intelligence và Project chỉ giữ context, locator và high-level status.

## Training và học

- Mỗi assignment là một training cycle: chuyển feedback đầy đủ cùng artifact, không rút mất sắc thái; yêu cầu Staff đọc Skill/job liên quan trước khi làm, tra bài học (`node scripts/recall.mjs`), báo mục *"Bài học đã áp dụng"* và kèm mục ngắn **"Ứng viên học nghề / đúc Skill (nếu có)"** khi gửi `worker_done` (tách rõ phần riêng brand với kỹ năng nghề dùng chung).
- **Khép vòng học chủ động (Coordinator):** cả **OS Intelligence** và **Team Lead của Project** có thể duyệt chốt bài học nghề (`MEMORY.md`, `memory/<slug>.md`) và đúc/cập nhật Skill nghề (`skills/<name>/SKILL.md`) cho Staff theo **4 hàng rào**:
  1. *Chống ô nhiễm Project:* rule riêng brand chỉ ở `Project/brand/` hoặc `brand/feedback.md`; bài học nghề ưu tiên `memory/<slug>.md` có `khi:`, chỉ vào `MEMORY.md` khi đúng cho mọi brand.
  2. *Chỉ học từ bằng chứng kết quả thật:* không tự đẻ bài học/Skill sau mọi task lẻ chưa kiểm chứng.
  3. *Đúng ownership repo:* Coordinator gửi `/chot` hoặc `/learn` qua `orca orchestration send --to dispatch:<id>` để chính Staff tự ghi, tự kiểm, đồng bộ `agy-bridge` (nếu có bật) khi Skill đổi và **tự commit local hẹp** chỉ đúng file bài học/Skill/job của vòng đó (tuyệt đối không push/remote/sửa lịch sử/gom file lạ).
  4. *Báo hậu kiểm 1 dòng & giữ cổng duyệt hệ trọng:* thêm đúng 1 dòng cuối báo cáo gửi người dùng (Staff + bài học/Skill vừa lưu), đồng thời vẫn xin người dùng duyệt khi đổi `ROLE.md`, thêm/xóa Staff, cài plugin/MCP, chi tiền, publish, push Git hoặc luật brand dứt khoát.
- Intelligence học lỗi chọn owner, làm rõ brief, task contract, truyền feedback và nghiệm thu. Staff học kỹ năng trong đúng repo Staff; brand judgment ở Project. Tiến bộ đo bằng correction/rework giảm và lỗi cũ không tái diễn, không bằng số note.

WORK giữ checkpoint và locator bền vững, không giữ credentials. Orca giữ runtime state, không là bản duy nhất của brief/output/quyết định.
