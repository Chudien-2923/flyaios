# FlyAIOS Release

- Source version: V2.1.0
- Updated: 2026-12-02
- Distribution status: bản chuẩn bị local cho V2.1.0 (chưa phát hành công khai; bản công khai gần nhất là tag `v2.0.0` tại https://github.com/Chudien-2923/flyaios)
- Intelligence contract: V0.2.3
- Staff contract: V0.2.19
- Projects contract: V0.2.7
- Builder App contract: V0.2.3

## Mục đích

Bản ship là clean teaching distribution. Nó giữ generic operating system, Factory specs, runtime hook, portable Skills và khả năng tạo Staff/Project/Builder app từ prompt; không chứa dữ liệu, work, research, output hoặc runtime history của người phát hành.

## Ngôn ngữ phân phối

Public README, changelog, repository description và release notes dùng tiếng Việt làm ngôn ngữ chính vì nhóm học viên chủ yếu là người Việt Nam. Thuật ngữ kỹ thuật MAY giữ bằng tiếng Anh khi cách đó chính xác hoặc dễ hiểu hơn; không dịch máy móc chỉ để thuần Việt.

## SemVer cho Ship

- **Major:** breaking layout, ownership hoặc migration contract.
- **Minor:** capability/spec/Skill mới tương thích ngược.
- **Patch:** bug, security, link, wording hoặc adapter fix không đổi contract chính.

Version Ship độc lập với version bốn component. Một release phải ghi rõ component matrix như header trên.

## Include / exclude

| Loại thay đổi từ hệ thống nguồn | Hành động với Ship |
| --- | --- |
| Generic instruction, Factory rule, spec, Skill, adapter | Đánh giá và port có kiểm chứng |
| Security hoặc compatibility fix | Ưu tiên patch release |
| USER, context, work, daily, meeting, private decision | Không copy |
| Staff/Project instance, brand facts, assets, outputs | Không copy vào clean distribution |
| Learner-created Staff/Project/app repositories | Nằm ngoài repo Intelligence, trong các container `../OS Staff/`, `../OS Projects/`, `../OS Builder/`; mỗi repo có Git riêng |
| Runtime hook/script | Ship mã nguồn kèm test; chuỗi prompt và fixture dùng xưng hô trung tính, ví dụ giả |
| Playbook/knowledge | Chỉ ship khi được chọn làm curriculum/public method và không chứa dữ liệu riêng |
| Runtime IDs, transcript, absolute machine path, credentials | Không ship |

## Quy trình phát hành nâng cấp

1. Đọc release hiện hành, source specs/Skills và feedback có evidence.
2. Lập migration matrix: source artifact → ship artifact → include/exclude/transform → compatibility → verification.
3. Áp dụng trên bản Ship source-of-truth; không duplicate private state để rồi cố scrub sau.
4. Chạy privacy scan, mandatory inventory, wikilink/locator, Skill hash/symlink, `bun test` của runtime, learner-data ignore boundary và fresh prompt smoke cho tạo Staff/Project/app.
5. Cập nhật release, registry và log; ghi migration notes cho learner instances.
6. Không tự sửa bản learner đang dùng. Upgrade learner phải giữ `USER`, context, work, child Staff/Project repositories, assets và output; conflict/breaking change cần checkpoint cùng approval.
7. Từ V2.0.0, bản phát hành không sửa file của người dùng theo [bảng chủ sở hữu file](../INSTALL.md#bảng-chủ-sở-hữu-file). Khi sửa file trộn thì không đụng vào dòng hay khối của người dùng. Mỗi mục CHANGELOG ghi "File dễ xung đột khi cập nhật".

## Fresh-install acceptance

- Gốc repo là nội dung `OS Intelligence`: starter files, `README.md`, `INSTALL.md`, `CHANGELOG.md`, `VERSION`, `.gitignore`. Không có folder `OS Staff`, `OS Projects`, `OS Builder` hay `.gitkeep` trong repo.
- Agent cài theo `INSTALL.md` vào `<folder chứa>/OS Intelligence` và tạo ba container `OS Staff`, `OS Projects`, `OS Builder` bên cạnh; chạy lại cài đặt trên folder đã cài thì chuyển sang cập nhật, không ghi đè.
- `.gitignore` loại sổ `.omp/state/`, plugin cài trên máy `.omp/plugins/` và `.superpowers/`.
- Intelligence có mandatory starter, clean USER/context/work/wiki/registry, danh bạ rỗng, hook `freshness` + `builder-boundary` cài sẵn và cầu nối tùy chọn `11-factory/agy-bridge/` cho Antigravity CLI (`agy`).
- Mười canonical Skills (`skill-creator`, `pre-compact`, `close`, `repo-reconcile`, ba Worktree Sync Skills, `io-map`, `learn`, `vibe-coding`) cùng Claude adapters resolve về đúng realpath.
- `bun test 11-factory` pass từ root `OS Intelligence`.
- Prompt tạo Staff/Project/app route đúng spec, target sibling container, file vận hành bắt buộc và standalone Git boundary.
- Fresh Intelligence session và Staff/Project first-use session hiển thị đúng JSONL path cùng exact resume command khi runtime hỗ trợ; resume command tải lại đúng thread.
- Không có private names, brand data, machine-specific absolute paths, runtime IDs hoặc production artifacts.

## Nâng cấp từ V2.0.0 lên V2.1.0

V2.1.0 là minor release tương thích ngược, giữ nguyên bố cục V2.0.0 (`OS Intelligence` là gốc repo, 3 container `OS Staff`/`OS Projects`/`OS Builder` nằm bên cạnh). Từ bản V2.0.0, người dùng mở Agent trong `OS Intelligence` và nói **"Cập nhật FlyAIOS"** theo mục "Cập nhật" trong [INSTALL.md](../INSTALL.md#cập-nhật). Các repo con trong `OS Staff/`, `OS Projects/`, `OS Builder/` không tự nâng theo; nâng từng repo khi có nhu cầu theo spec mới.

## Nâng cấp lên V2.0.0

V2.0.0 đổi tên thành FlyAIOS và đổi bố cục: gốc repo giờ chính là `OS Intelligence`. Không có đường nâng tại chỗ từ V1.0.0 trở về trước: cài mới vào một folder khác theo `INSTALL.md`. Cập nhật từ V2.0.0 trở đi làm theo mục "Cập nhật" trong `INSTALL.md`.

## Upgrade history

### V2.1.0

- Nâng component matrix: Intelligence V0.2.3, **Staff V0.2.19** (từ V0.2.16), **Projects V0.2.7** (từ V0.2.3), **Builder App V0.2.3** (từ V0.2.2).
- **Staff V0.2.18–V0.2.19:** giao bài học chủ đề theo dòng đúng lúc với `khi:` và `scripts/recall.mjs` v0.3.1 (`learning-loop.ts` v0.3.1); bóc vỏ bao Orca lượt 1 & 2+, cô lập `/chot` và `jobs/` theo Project ID/slug; `learn.ts` v0.2.10 hỗ trợ Coordinator (Team Lead / OS Intelligence) tự chủ chốt bài học & đúc Skill theo 4 hàng rào và ngoại lệ commit local hẹp cho riêng vòng học (tuyệt đối không push).
- **Projects V0.2.5–V0.2.7:** Team Lead tra danh bạ `OS Staff` spawn đúng Staff tại workspace Staff, nối mạch bằng `orca orchestration send --to dispatch:<id>` (thay `worker-retain` đã bỏ), khép vòng học chủ động theo 4 hàng rào, và điều phối app Builder bằng Skill `vibe-coding` + hook `builder-boundary`.
- **Builder App V0.2.3:** chuẩn hóa quy trình VibeCoding thành Skill `vibe-coding` 3 cấp (Sửa nhỏ / Gọn / Đầy đủ) và 4 file chuẩn trong repo app (`docs/PRD.md`, `IMPLEMENTATION_PLAN.md`, `docs/opendesign/MASTER_PROMPT.md`, `TEST_PLAN.md`), hỗ trợ cả người dùng trực tiếp vibe coding lẫn điều phối qua Orca; `create-app.ts` v0.2.3 tự copy Skill `vibe-coding`.
- **Intelligence & trải nghiệm chung:** thêm cầu nối tùy chọn `11-factory/agy-bridge/` cho Antigravity CLI (`agy`) dùng lại hook/Skill/plugin/MCP của OMP; thêm bản hướng dẫn sạch `11-factory/flyaios-team-lead-guide.md`; thêm kinh nghiệm nghiệm thu output sáng tạo `09-knowledge/creative-output-acceptance.md`; cập nhật `io-map` và `session-ledger` v0.1.3; sửa bảng chủ sở hữu file trong `INSTALL.md` để tách `03-work/ORCHESTRATION.md` về nhóm `Của hệ thống`.
- **Không đóng gói trong Ship V2.1.0:** tích hợp bảng việc Jira (Staff V0.2.17 / Projects V0.2.4) để giữ phân phối sạch và không phụ thuộc cấu hình ngoài.
- **Kiểm chứng trên bản local trước khi phát hành:**
  - `bun test 11-factory`: **282 pass, 0 fail** trên 21 file; `freshness-cli.ts check`: **0 finding, 0 lỗi**; **180 wikilink/heading** không gãy; **10/10 Skill** hợp lệ theo `quick_validate.py` và 10 Claude adapter đúng realpath; quét dữ liệu riêng & thành phần loại trừ sạch; không sửa bất kỳ file nhóm `Của người dùng` nào so với `v2.0.0`.
  - Phiên Oh My Pi 19.4.1 thật nâng cấp `v2.0.0 → v2.1.0` có dữ liệu người dùng (`USER.md` kèm thay đổi chưa commit, `log.md`, `catalog.md`, dòng instance trong `registry.md`): tạo nhánh sao lưu, merge sạch giữ nguyên dữ liệu người dùng và dòng instance, nâng `03-work/ORCHESTRATION.md`, 282/282 test pass.
  - Ba phiên Oh My Pi 19.4.1 mới chỉ đọc trên bản sạch (mô phỏng máy chỉ dùng OMP không có `agy`): tạo Staff V0.2.19, tạo Project V0.2.7 và tạo/điều phối Builder App V0.2.3 + `vibe-coding` đều route đúng spec/Skill/hook, không mutation.
- **Chưa kiểm:** máy sạch chưa có marketplace plugin, chạy thật `agy-bridge/sync.ts --install` trên máy chưa từng cài `agy`, Claude Code và Codex runtime.

### V2.0.0

- Đổi tên AI OS Ecosystem Ship thành FlyAIOS; repo GitHub đổi tên thành `flyaios`.
- Bố cục mới: gốc repo là `OS Intelligence`; bỏ ba container `.gitkeep` và các luật ignore repo con. Agent tạo container khi cài.
- Thêm `INSTALL.md` cho Agent: cài mới có kiểm folder và công cụ, cập nhật theo tag phát hành có nhánh sao lưu, bảng chủ sở hữu file để xử lý xung đột.
- README rút còn ba bước cài; bảng công cụ chuyển sang `INSTALL.md`. Luật phát hành mới: không sửa file của người dùng.
- Component matrix giữ nguyên: Intelligence V0.2.3, Staff V0.2.16, Projects V0.2.3, Builder App V0.2.2.
- Hook `freshness` (`stale-checks` v0.1.1): khi registry có `- Ship release:`, `VERSION` được so với version phát hành thay cho spec Intelligence, nên bố cục mới không còn báo lệch giả.
- Kiểm chứng trên bản local trước khi phát hành:
  - 169 test pass; 141 wikilink không gãy; 9 Skill và adapter Claude không đổi so với V1.0.0 (chỉ đổi chỗ); quét dữ liệu riêng không có kết quả.
  - Phiên Oh My Pi thật cài vào folder có dấu cách và dấu tiếng Việt: clone đúng `OS Intelligence`, tạo ba container thường, cài hai plugin, chạy `baseline`, test pass, lượt đầu có `Session hiện tại`.
  - Chạy lại cài đặt trên folder đã cài thì chuyển sang cập nhật, không ghi đè. Folder có file lạ thì Agent hỏi lại, không clone.
  - Cập nhật lên một tag thử có xung đột ở `USER.md` và `AGENTS.md`, kèm thay đổi chưa commit: tạo nhánh sao lưu, giữ `USER.md` của người dùng, `AGENTS.md` lấy bản mới rồi gắn lại câu người dùng thêm, `registry.md` giữ dòng instance, test pass.
  - Prompt tạo Staff route tới `../OS Staff/<id>`, không ghi file.
- Chưa kiểm: máy sạch chưa có marketplace plugin, Claude Code và Codex (giống V1.0.0).

### V1.0.0

- Thêm lớp OS Builder (spec V0.2.2, `builder-runtime/`) và container `OS Builder/`.
- Ship runtime hook kèm test cho Intelligence, Staff, Project và app; script `bu-headless`; danh bạ rỗng.
- Nâng component matrix: Intelligence V0.2.3, Staff V0.2.16, Projects V0.2.3, Builder App V0.2.2; thêm Skill `io-map`, `learn`.
- Hook `freshness` xác định root Intelligence theo vị trí runtime, đúng cả khi Intelligence nằm trong repo Ship.
- Major release: đổi layout, cách giữ brand của Project, OMP-first. Instance không tự nâng; hướng dẫn nâng cấp ở mục trên.
- Kiểm chứng trên bản clone sạch: 167 test, 9 Skill, 141 wikilink, privacy/credential, ignore boundary, năm phiên OMP mới chỉ đọc (lượt đầu, tạo Staff/Project/app, `io-map` không tự bật). Chưa kiểm resume command thật, cài plugin/`create-app.ts` thật trên máy mới, Codex/Claude runtime.

### V0.5.0

- Thêm repository hygiene capability: `repo-reconcile` dùng evidence hierarchy, bảo toàn historical records và bắt exact approval trước delete/move/archive.
- Thêm ba Worktree Sync Skills cho từng hướng local `main`/worktrees; dirty/draft/concurrently owned state được preserve, commit/merge dùng approval packet và remote push ngoài scope mặc định.
- Nâng continuity contract: explicit Inbox routing, event-based Daily và no-backfill mặc định trong `pre-compact`.
- Component contracts/layout giữ nguyên; learner instance không tự nâng và migration phải giữ learner state.
- Seven-Skill validation, privacy/inventory/link/ignore/clean-clone checks và fresh OMP direction/gate smokes pass.
- Source, tag và GitHub Release V0.5.0 đã phát hành; release được đánh dấu Latest.

### V0.4.0

- Thêm generic Orchestration V2: outcome contract, Progressive Context Gate, one implementation owner, risk-based verification và Natural Gate Receipt.
- Thêm worker continuity curriculum: reuse trong feedback loop, fresh worker tại accepted natural gate, recovery trước duplicate.
- Dạy model/autocompact theo risk và provider economics hiện hành; không ship tên model, pricing, threshold hoặc global config riêng của người phát hành.
- Component contracts và layout giữ nguyên. Learner instance không tự nâng; migration phải giữ toàn bộ learner state.
- Git checkpoints/push và remote clean-clone proof pass: VERSION 0.4.0, clean status, mandatory files, privacy, 110 links, Skills/adapters và parent ignore boundary đều đạt.
- Source, tag và GitHub Release V0.4.0 đã phát hành; release được đánh dấu Latest.

### V0.3.0

- Bổ sung repository metadata bắt buộc và standalone Git boundary cho mọi Staff/Project mới.
- Thêm parent `.gitignore` bảo vệ learner-created child repositories khỏi accidental commit vào Ship.
- Nâng generic AGENTS/Skill authoring contract, scrub source-instance identity và giữ Skills bundled không đổi.
- Source, tag và GitHub Release V0.3.0 đã phát hành; V0.2.0 được backfill thành historical release.

### V0.2.0

- Thêm session JSONL/resume locator cho Intelligence và contract bắt buộc trong mọi Staff/Project mới.
- Nâng component matrix lên Intelligence V0.2.2, Staff V0.2.4 và Projects V0.1.4.
- Giữ runtime transcript/cache ngoài repo; learner instance không bị ghi đè khi nâng cấp.
- Source V0.2.0 được giữ tại historical tag/GitHub Release V0.2.0.

### V0.1.2

- Việt hóa public README, changelog, GitHub description và release notes theo audience contract.
- Giữ English technical terms khi rõ nghĩa hơn.
- Component contracts, runtime behavior, Skills và privacy boundary không đổi.

### V0.1.1

- Thêm public README, root VERSION và CHANGELOG.
- Giữ hai product folders rỗng qua `.gitkeep` để fresh clone tái tạo đúng layout.
- Chuẩn bị public GitHub metadata và release notes; component contracts không đổi.

### V0.1.0

Initial clean teaching distribution.

Verification:

- Root/empty instance folders, mandatory Intelligence inventory và privacy scan: pass.
- 97 active wikilinks/headings: pass.
- Exact Skill trees/lock/adapters và official validation cho ba Skills: pass.
- Fresh OMP 18.11.3 read-only Staff/Project creation prompts: pass, no mutation.