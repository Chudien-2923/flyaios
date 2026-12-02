---
name: vibe-coding
description: Quy trình VibeCoding để xây dựng app trong OS Builder — brief → research + brainstorm → PRD → IMPLEMENTATION_PLAN có checkbox → UI/UX + Master Prompt OpenDesign → merge export → code → TEST_PLAN + test như người dùng thật → vòng sửa. Dùng khi bắt đầu app mới, thêm tính năng, đổi hành vi, nhận file zip OpenDesign, test/nghiệm thu, hoặc người dùng hỏi app làm tới đâu. Dùng cho cả Builder App Agent trong repo app lẫn OS Intelligence / Team Lead khi điều phối build app qua Orca (kể cả khi người dùng chỉ nói "làm landing page", "build tool", "thêm tính năng cho app", "OpenDesign xong rồi"), để mỗi bên đúng vai và quy trình co giãn theo độ phức tạp của app.
---

# VibeCoding cho OS Builder

Người dùng có thể không phải người kỹ thuật và xây dựng app bằng cách đưa brief, cùng AI brainstorm, duyệt vài mốc rồi nghiệm thu. Quy trình này giữ cho mỗi session mới vẫn bám đúng dự án, để người dùng luôn biết app đang tới đâu, và để không bên nào làm đè lên việc của bên khác.

## Ai làm gì

| Vai | Làm | Không làm |
|---|---|---|
| **Builder App Agent** (session trong repo `OS Builder/<app>`) | Research, chọn stack, viết PRD, plan, UX flow, Master Prompt OpenDesign, merge export, code, viết TEST_PLAN, test bằng trình duyệt, sửa lỗi | Tự publish, deploy production, chi tiền, push, đăng nhập tài khoản thật khi người dùng chưa duyệt |
| **Coordinator** (OS Intelligence hoặc Team Lead của Project) | Giao từng bước qua Orca, trả lời Builder bằng context đã có (brand, quyết định cũ), chuyển câu hỏi cho người dùng và câu trả lời của người dùng về nguyên ý, review evidence tại cổng, báo người dùng | Viết PRD, plan, Master Prompt, TEST_PLAN hay code thay Builder; tự research stack/UX cho app; giữ bản PRD thứ hai |
| **Người dùng** | Brief, trả lời câu hỏi brainstorm, duyệt ở các cổng, chạy OpenDesign, nghiệm thu | Quản lý worker, vào repo khi đã giao điều phối |

Lý do tách vai như vậy: Builder là bên phải sống với code, nên PRD và plan phải do Builder viết và nằm trong repo, để mọi session sau đọc đúng một nguồn. Khi coordinator viết thay, Builder chỉ còn chép lại, hai bên hiểu lệch nhau, và người dùng phải đứng giữa gỡ rối.

Khi người dùng tự vibe coding trực tiếp trong repo thì không có coordinator: Builder hỏi người dùng thẳng, các bước và file giữ nguyên.

## Chọn cấp quy trình trước khi làm

Quy trình phải vừa với app, không biến site tĩnh thành dự án nặng. Builder đề xuất cấp ở lượt kickoff, kèm một câu lý do; người dùng có thể đổi.

| Cấp | Khi nào | Khác biệt |
|---|---|---|
| **Sửa nhỏ** | Đổi chữ, sửa lỗi rõ, chỉnh một phần trong phạm vi PRD | Làm thẳng; tick hoặc thêm dòng trong `IMPLEMENTATION_PLAN.md` nếu liên quan. Không cần cổng |
| **Gọn** | Site tĩnh/landing, extension hoặc tool nhỏ, ít màn hình, không có tài khoản người dùng, thanh toán tự xử lý hay dữ liệu nhạy cảm phức tạp | PRD 1–2 trang; research nhanh vài nguồn; plan 5–15 checkbox; G1 gộp PRD + plan trong một lần trình; OpenDesign chỉ khi người dùng muốn; TEST_PLAN là checklist + một lượt đi thử thật trên desktop và mobile |
| **Đầy đủ** | Có backend, tài khoản, thanh toán, dữ liệu người dùng, tích hợp bên ngoài hoặc nhiều luồng | Đủ các bước bên dưới, research sâu có nguồn, TEST_PLAN đủ chức năng + UI + UX + đi thử như người dùng thật |

Lỡ chọn thấp mà app phình ra (thêm tài khoản, thanh toán…), Builder nói rõ và đề xuất nâng cấp tại cổng gần nhất.

## Các bước

1. **Kickoff:** nhận brief (lời người dùng + locator Project nếu có), chọn cấp.
2. **Research + brainstorm:** Builder research best practice và stack phù hợp, hỏi người dùng từng câu có ảnh hưởng tới thứ sẽ build, rồi viết `docs/PRD.md` và khai báo PRD trong `AGENTS.md`.
3. **Plan:** Builder viết `IMPLEMENTATION_PLAN.md` có checkbox từ PRD. → **G1: người dùng duyệt PRD + Plan.**
4. **UI/UX:** Builder brainstorm UI với người dùng, tự research để dựng UX flow, cập nhật PRD/plan nếu cần, viết `docs/opendesign/MASTER_PROMPT.md` (dán kèm PRD khi dùng). → **G2: người dùng chạy OpenDesign, gửi file zip export.** Bỏ bước này khi người dùng không cần OpenDesign.
5. **Code:** Builder merge export vào repo, code bám PRD + plan, tick checkbox kèm commit theo mốc, giữ `scripts/check.sh` pass.
6. **Test:** Builder viết và chạy `TEST_PLAN.md`: chức năng, UI, UX, đi thử như người dùng thật trên trình duyệt; ghi kết quả + evidence. → **G3: người dùng nghiệm thu.**
7. **Vòng sửa:** lỗi phát hiện ra → thêm checkbox vào plan rồi sửa. Tính năng mới chưa có trong PRD → cập nhật PRD trước (**G4: người dùng duyệt**), rồi mới cập nhật plan.

Thứ tự này tồn tại để UI không bị code trước khi người dùng chốt nhìn và cảm giác của app. Phần nền không phụ thuộc giao diện (logic, API, lưu trữ) có thể làm sau G1, song song lúc người dùng đang làm OpenDesign, miễn là ghi rõ trong plan.

## Bốn file nguồn chính trong repo app

| File | Vai trò |
|---|---|
| `docs/PRD.md` | Làm gì, cho ai, vì sao, phạm vi, stack, tiêu chí thành công. Nguồn duy nhất của yêu cầu sản phẩm |
| `IMPLEMENTATION_PLAN.md` (root) | Checkbox theo giai đoạn = tiến độ. Ai hỏi "tới đâu rồi" thì đọc file này |
| `TEST_PLAN.md` (root) | Ca kiểm thử, kết quả, evidence, lỗi còn mở |
| `docs/opendesign/MASTER_PROMPT.md` | Prompt người dùng dán vào OpenDesign (chỉ khi dùng OpenDesign) |

Mẫu ở `assets/`. `AGENTS.md` mục Dự án luôn trỏ tới bốn file này và ghi cấp quy trình + cổng hiện tại, để session mới bám đúng ngay.

Superpowers (brainstorming, writing-plans, TDD, verification) là cách làm, không phải chỗ lưu thứ hai: kết quả brainstorm vào PRD; plan chi tiết của một task lớn có thể nằm ở `docs/superpowers/plans/` và được link từ checkbox tương ứng, nhưng tiến độ chỉ tính theo `IMPLEMENTATION_PLAN.md`.

## Đọc tiếp theo vai

- Bạn là Agent trong repo app → `references/builder.md`.
- Bạn là OS Intelligence hoặc Team Lead điều phối → `references/coordinator.md`.
