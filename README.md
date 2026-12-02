# FlyAIOS

Bản khởi tạo sạch, có quản lý phiên bản để giảng dạy cách xây dựng một hệ điều hành AI cá nhân gồm bốn lớp: **OS Intelligence** (Chief of Staff), **OS Staff** theo vai trò, **OS Projects** theo brand/workspace và **OS Builder** cho từng app.

Tài liệu dành chủ yếu cho học viên Việt Nam nên phần hướng dẫn và mô tả sử dụng tiếng Việt. Các thuật ngữ kỹ thuật như Staff, Project, Skill, Factory, hook, runtime, workflow, version và migration được giữ bằng tiếng Anh khi rõ nghĩa hơn.

## Phiên bản hiện hành

- FlyAIOS: **V2.1.0**
- OS Intelligence contract: **V0.2.3**
- OS Staff contract: **V0.2.19**
- OS Projects contract: **V0.2.7**
- OS Builder App contract: **V0.2.3**

Thay đổi theo từng release được ghi tại [CHANGELOG.md](CHANGELOG.md). Contract chi tiết của component, hướng dẫn tổng quan Team Lead ([`11-factory/flyaios-team-lead-guide.md`](11-factory/flyaios-team-lead-guide.md)) và quy trình phát hành nằm trong [`11-factory/`](11-factory/).

## Cài đặt

Bạn cần một máy macOS và một AI Agent chạy trong Terminal, khuyến nghị [Oh My Pi](https://omp.sh); Claude Code hoặc Codex cũng được. Không cần biết Git.

1. Tạo một folder trống, ví dụ `FlyAIOS` trong `Documents`.
2. Mở Terminal, `cd` vào folder đó rồi chạy Agent (ví dụ `omp`).
3. Dán câu sau cho Agent:

```text
Cài FlyAIOS vào folder này theo hướng dẫn tại https://github.com/Chudien-2923/flyaios/blob/main/INSTALL.md
```

Agent sẽ kiểm công cụ còn thiếu (hỏi bạn trước khi cài), tải FlyAIOS, cài plugin, chạy kiểm tra và đưa bạn lệnh mở Agent trong `OS Intelligence`. Hướng dẫn chi tiết Agent làm theo nằm ở [INSTALL.md](INSTALL.md).

Sau khi cài, folder của bạn có dạng:

```text
FlyAIOS/
├── OS Intelligence/   # Git repo này: Chief of Staff, nghiên cứu, Factory, Playbook, Skills và runtime hook
├── OS Staff/          # Trống cho tới khi Intelligence tạo Staff theo vai trò
├── OS Projects/       # Trống cho tới khi Intelligence tạo brand/project workspace
└── OS Builder/        # Trống cho tới khi Intelligence tạo repo app để vibe coding
```

Chỉ `OS Intelligence` là Git repo. Ba folder còn lại là container tổ chức local do Agent tạo khi cài. Mỗi Staff/Project/app được tạo bên trong là một Git repo riêng với history, remote và quyền riêng, nằm ngoài repo `OS Intelligence`.

## Ưu tiên Oh My Pi

Ship dùng **Oh My Pi (OMP)** làm harness chính: các hook tự động (giữ Markdown đúng hiện trạng, vòng học của Staff, danh bạ hệ sinh thái, sức khỏe Project, nhắc ranh giới Builder, cổng kiểm tra của app) chạy trong OMP. Nếu dùng thêm **Antigravity CLI (`agy`)**, bạn có thể bật cầu nối tùy chọn `11-factory/agy-bridge/` (xem [INSTALL.md](INSTALL.md)) để dùng lại cùng bộ hook, Skill, plugin và MCP cấu hình ở phía OMP. Codex hoặc Claude Code vẫn đọc được Markdown và Skill, nhưng không chạy hook; khi đó các bước hook làm hộ phải làm tay theo spec.

## Bắt đầu sử dụng

1. Mở Agent trong folder `OS Intelligence` (Agent cài đặt đã đưa bạn lệnh này).
2. Bắt đầu phiên mới. Agent sẽ đọc `AGENTS.md`, `IDENTITY.md`, `SOUL.md` và `USER.md` sạch. Trong câu trả lời đầu tiên, Agent cung cấp `Session hiện tại` gồm JSONL path và exact resume command khi runtime hỗ trợ.
3. Prompt tự nhiên, ví dụ:
   - `Hãy tạo cho tôi một AI Staff Content Writer.`
   - `Hãy tạo Project cho brand của tôi.`
   - `Hãy tạo app quản lý lịch hẹn để tôi vibe coding.`
4. Intelligence dùng Factory specs để tạo đúng repo con với file vận hành, hook, Skill và standalone Git, kiểm tra bằng phiên OMP mới, rồi ghi registry và danh bạ.

## Cập nhật

Trong `OS Intelligence`, nói với Agent: **"Cập nhật FlyAIOS"**. Agent lưu và tạo nhánh sao lưu trước, tóm tắt có gì mới, lấy đúng bản phát hành, xử lý xung đột theo [bảng chủ sở hữu file](INSTALL.md#bảng-chủ-sở-hữu-file) (file của bạn như `USER.md`, `03-work/`, `log.md` luôn giữ bản của bạn), chạy kiểm tra rồi báo lại. Chi tiết ở [INSTALL.md](INSTALL.md#cập-nhật).

## Ranh giới của bản sạch

Repository không chứa hồ sơ cá nhân, private work, research, runtime IDs, Staff/Project/app instances, brand data, assets hoặc production outputs của người phát hành. Dữ liệu của bạn chỉ được thêm trong quá trình sử dụng và thuộc instance của chính bạn.

Không dùng repo `OS Intelligence` để version hoặc publish repo con; mỗi repo con chỉ được commit/remote/push trong phạm vi bạn duyệt. Agent không tự điều khiển máy tính hay trình duyệt cá nhân của bạn: trang công khai mở bằng `bu-headless`, trang cần đăng nhập do bạn tự thao tác.

## Quản lý phiên bản và nâng cấp

Ship release dùng SemVer độc lập với version của bốn component specs:

- **Major:** breaking change về layout, ownership hoặc migration contract.
- **Minor:** capability, spec hoặc Skill mới có backward compatibility.
- **Patch:** sửa packaging, security, compatibility, links hoặc documentation mà không đổi contract chính.

V2.0.0 là major release: đổi tên thành FlyAIOS và đổi bố cục, gốc repo giờ chính là `OS Intelligence`. Bản V1.0.0 trở về trước không nâng tại chỗ; hãy cài mới vào một folder khác theo mục Cài đặt. Từ V2.0.0, bản phát hành không sửa file của người dùng, và CHANGELOG ghi rõ file nào dễ xung đột khi cập nhật. Quy trình phát hành ở [`11-factory/release.md`](11-factory/release.md).

## Skills và license

Anthropic `skill-creator` đi kèm vẫn giữ upstream Apache-2.0 license tại `.agents/skills/skill-creator/LICENSE.txt`. Release này chưa khai báo repository-wide license riêng.

Bundled Skills của Intelligence (10 Skills):

- `/skill:vibe-coding` — quy trình VibeCoding 3 cấp (Sửa nhỏ / Gọn / Đầy đủ) cho app Builder, dùng được cả khi trực tiếp làm lẫn khi OS Intelligence / Team Lead điều phối qua Orca.
- `/skill:pre-compact` và `/skill:close` — continuity trước compact hoặc đổi session; đối soát session cũ do hook `freshness` báo.
- `/skill:repo-reconcile` — audit stale information/history và đề xuất cleanup có approval gate.
- `/skill:sync-worktrees-from-main`, `/skill:merge-worktrees-into-main`, `/skill:sync-main-with-worktrees` — đồng bộ local `main` và worktrees theo từng hướng.
- `/skill:io-map` — khung Input/Output kèm bản đồ Excalidraw; chỉ bật khi bạn yêu cầu cho một việc.
- `/skill:learn` — chế độ học có learning map, kết thúc bằng Markdown và HTML hub.
- `skill-creator` — tạo, sửa, đánh giá Skill.
