# Cài đặt và cập nhật FlyAIOS

Tài liệu này dành cho AI Agent (Oh My Pi, Claude Code, Codex…). Người dùng chỉ cần mở Agent trong folder muốn cài và nói: "Cài FlyAIOS vào folder này theo hướng dẫn tại https://github.com/Chudien-2923/flyaios/blob/main/INSTALL.md". Agent làm theo từng bước dưới đây, giải thích ngắn bằng tiếng Việt và không bỏ bước.

Quy tắc chung:

- Không xoá, ghi đè hay di chuyển file của người dùng. Chưa chắc thì dừng lại và hỏi.
- Mọi đường dẫn trong lệnh phải nằm trong nháy kép, vì tên folder có thể có dấu cách hoặc dấu tiếng Việt.
- Chỉ tự chạy lệnh cài công cụ khi người dùng đã đồng ý.

Cấu trúc sau khi cài:

```text
<folder người dùng chọn, ví dụ FlyAIOS>/
├── OS Intelligence/   # Git repo này: Chief of Staff, Factory, Skills, hook
├── OS Staff/          # folder thường; mỗi Staff tạo sau là một Git repo riêng
├── OS Projects/       # folder thường; mỗi Project là một Git repo riêng
└── OS Builder/        # folder thường; mỗi app là một Git repo riêng
```

## Cài mới

### Bước 1. Kiểm folder hiện tại

Folder hiện tại (cwd) là folder chứa. Xét theo thứ tự:

1. Nếu cwd là thư mục nhà (`~`), `Desktop`, `Documents` hoặc `Downloads`: hỏi người dùng có muốn tạo folder con `FlyAIOS` rồi cài vào đó không. Chưa có câu trả lời thì không làm gì.
2. Nếu cwd có `.git` ở gốc và có folder con `OS Intelligence/`: đây là bố cục V1.0.0 cũ. Dừng, giải thích rằng V2.0.0 cần cài mới vào một folder khác, không làm gì thêm.
3. Nếu cwd đã có `OS Intelligence/`:
   - `git -C "OS Intelligence" remote get-url origin` trỏ tới repo `flyaios` (hoặc tên cũ `ai-os-ecosystem-ship`): chuyển sang mục **Cập nhật**, không cài lại.
   - Không phải repo FlyAIOS: dừng và báo cho người dùng.
4. Nếu cwd có file hoặc folder khác ngoài `OS Staff`, `OS Projects`, `OS Builder`, `OS Worktree` và `.DS_Store`: liệt kê chúng và hỏi người dùng có chắc muốn cài ở đây không.
5. Folder trống: tiếp tục.

### Bước 2. Kiểm công cụ

| Công cụ | Kiểm | Cách cài khi thiếu | Bắt buộc |
| --- | --- | --- | --- |
| Git | `git --version` | macOS: `xcode-select --install` | Có |
| Bun | `bun --version` | `curl -fsSL https://bun.sh/install \| bash` | Có (chạy hook, script, test) |
| Oh My Pi (`omp`) | `omp --version` | Theo hướng dẫn chính thức tại https://omp.sh | Khuyến nghị |
| Antigravity CLI (`agy`) + `agy-bridge` | `agy --version` | Tùy chọn: cài `agy`, rồi từ `OS Intelligence` chạy `bun 11-factory/agy-bridge/sync.ts --install && bun 11-factory/agy-bridge/sync.ts --all` để dùng lại hook, Skill, plugin và MCP của OMP trên `agy` | Không, chỉ khi muốn dùng thêm `agy` |
| Browser Use + `bu-headless` | `command -v browser-use bu-headless` | Theo [hướng dẫn upstream](https://github.com/browser-use/browser-harness/blob/main/install.md), chạy `browser-use install`, rồi copy `OS Intelligence/11-factory/shared-runtime/bu-headless` vào một thư mục trong `PATH` (ví dụ `~/.local/bin/`) và `chmod +x` | Không, cần khi Staff/Project mở trang web |
| Node ≥ 24.22.1, REA, plugin Logo Design + Ponytail | — | Theo spec Builder §2 và §4 sau khi cài | Không, chỉ khi tạo app Builder |

Thiếu công cụ bắt buộc thì đưa đúng lệnh cài, giải thích một câu nó dùng để làm gì và chờ người dùng đồng ý.

OMP không bắt buộc nhưng được khuyến nghị. Các hook tự động (giữ Markdown đúng hiện trạng, vòng học của Staff, danh bạ hệ sinh thái, sức khỏe Project, nhắc ranh giới Builder, cổng kiểm tra của app) chạy trong OMP, và có thể chạy trên Antigravity CLI (`agy`) khi cài cầu nối tùy chọn `11-factory/agy-bridge/`. Dùng Claude Code hoặc Codex thì Agent vẫn đọc được Markdown và Skill, nhưng các bước hook làm hộ phải làm tay theo spec. Nói rõ điều này với người dùng nếu họ không dùng OMP.

### Bước 3. Tải FlyAIOS

```bash
git clone https://github.com/Chudien-2923/flyaios.git "OS Intelligence"
mkdir -p "OS Staff" "OS Projects" "OS Builder"
```

Không đặt tên khác cho folder clone. Không chạy `git init` trong `OS Staff`, `OS Projects` hay `OS Builder`.

### Bước 4. Cài plugin và kiểm tra

Chạy trong `OS Intelligence`.

Có OMP:

```bash
omp plugin marketplace add obra/superpowers-marketplace
omp plugin marketplace add pbakaus/impeccable
omp plugin install superpowers@superpowers-marketplace --scope project
omp plugin install impeccable@impeccable --scope project
bun 11-factory/intelligence-runtime/freshness-cli.ts baseline --since <YYYY-MM-DD hôm nay>
```

Lệnh `baseline` đánh dấu các phiên OMP cũ trước ngày cài, để lần đầu hook `freshness` không liệt kê hàng trăm phiên cần đối soát.

Nếu người dùng có dùng thêm Antigravity CLI (`agy`) và đồng ý bật cầu nối `agy-bridge` (tùy chọn):

```bash
bun 11-factory/agy-bridge/sync.ts --install
bun 11-factory/agy-bridge/sync.ts --all
```

Chỉ có Claude Code: hướng dẫn người dùng tự gõ trong Claude Code (đây là lệnh của Claude Code, Agent không chạy hộ được):

```text
/plugin marketplace add obra/superpowers-marketplace
/plugin install superpowers@superpowers-marketplace
/plugin marketplace add pbakaus/impeccable
/plugin install impeccable@impeccable
```

Sau đó chạy `bun test 11-factory` trong `OS Intelligence`. Phải pass hết; có test lỗi thì dừng và báo.

### Bước 5. Mở lại Agent trong OS Intelligence

Agent chỉ nhận vai Chief of Staff khi chạy từ folder `OS Intelligence`. Kết thúc bằng:

1. Một lệnh để người dùng copy, dùng đúng Agent họ đang dùng, ví dụ `cd "<đường dẫn đầy đủ>/OS Intelligence" && omp` (hoặc `&& claude`).
2. Một câu gợi ý cho lượt đầu, ví dụ: `Chào bạn, hãy giới thiệu bạn có thể giúp tôi những gì.`
3. Một dòng: muốn cập nhật sau này thì nói "Cập nhật FlyAIOS" trong `OS Intelligence`.

## Cập nhật

Người dùng nói "Cập nhật FlyAIOS". Làm trong `OS Intelligence`:

1. **Lưu và sao lưu.** Nếu `git status` có thay đổi, commit với message `chore: lưu trước khi cập nhật`. Tạo nhánh sao lưu `backup/<YYYY-MM-DD>-truoc-v<bản mới>` tại commit hiện tại.
2. **Xem có gì mới.** Chạy `git fetch --tags origin`, so `VERSION` với tag phát hành mới nhất (`vX.Y.Z`). Đã là bản mới nhất thì báo và dừng. Tóm tắt CHANGELOG giữa hai bản bằng tiếng Việt. Nếu số đầu tăng (bản major), đọc mục nâng cấp tương ứng trong `11-factory/release.md` và hỏi người dùng trước khi làm tiếp.
3. **Lấy bản mới.** `git merge vX.Y.Z`: merge đúng tag phát hành, không merge `origin/main`.
4. **Xử lý xung đột** theo bảng chủ sở hữu file bên dưới. Mỗi xung đột ghi lại để báo ở bước 6.
5. **Kiểm tra.** `bun test 11-factory`. Nếu người dùng có bật `agy-bridge`, chạy thêm `bun 11-factory/agy-bridge/sync.ts --all` để đồng bộ Skill và hook mới sang `agy`. Lỗi thì báo, đề xuất quay về nhánh sao lưu (`git reset --hard backup/…`) và chỉ quay về khi người dùng đồng ý.
6. **Báo lại:** đã lên bản nào, có gì mới, xung đột nào được xử lý ra sao, nhánh sao lưu tên gì.

Repo con trong `OS Staff`, `OS Projects`, `OS Builder` không tự nâng theo. Muốn nâng thì nhờ Intelligence nâng từng repo theo spec mới.

## Bảng chủ sở hữu file

Xung đột chỉ xảy ra khi bản phát hành và người dùng cùng sửa một chỗ. Khi đó:

| Nhóm | File | Khi xung đột |
| --- | --- | --- |
| Của người dùng | `USER.md`, `01-inbox/`, `02-daily/`, `03-work/` (trừ `03-work/ORCHESTRATION.md`), `04-projects/`, `05-decisions/`, `06-meetings/`, `07-wiki/`, `10-context/`, `12-raw/`, `log.md`, `11-factory/catalog.md` | Giữ bản của người dùng |
| Của hệ thống | `AGENTS.md`, `CLAUDE.md`, `LEARNING.md`, `IDENTITY.md`, `SOUL.md`, `INSTALL.md`, `README.md`, `CHANGELOG.md`, `VERSION`, `skills-lock.json`, `03-work/ORCHESTRATION.md`, `11-factory/specs/`, `11-factory/*-runtime/`, `11-factory/agy-bridge/`, `11-factory/flyaios-team-lead-guide.md`, `11-factory/release.md`, `.agents/skills/`, `.claude/`, `.omp/hooks/` | Lấy bản mới; đoạn người dùng tự thêm còn hợp thì gắn lại, rồi báo người dùng đã gắn lại những gì |
| Trộn | `11-factory/registry.md`, `11-factory/index.md`, `index.md`, `08-playbook/`, `09-knowledge/`, `.omp/freshness.json` | Phần contract hoặc hệ thống lấy bản mới; dòng instance, ghi chú và nội dung người dùng thêm giữ nguyên. Không chắc thì lập bảng so sánh hai bản và hỏi |

File không có trong bảng: coi như file trộn.

## Khi gặp lỗi

- Dừng ở bước đang làm, báo lỗi nguyên văn và giải thích ngắn.
- Không xoá folder, không `git reset --hard`, không `git clean` khi người dùng chưa đồng ý.
- Lỗi mạng khi clone hoặc cài plugin: thử lại một lần, vẫn lỗi thì báo người dùng kiểm tra mạng.
