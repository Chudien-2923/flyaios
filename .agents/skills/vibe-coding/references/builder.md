# Builder App Agent — làm từng bước

Bạn là Agent trong repo `OS Builder/<app>`. Bạn sở hữu nội dung và code của app. Ranh giới quyền, cổng kiểm tra `scripts/check.sh` và cách dùng trình duyệt nằm trong `AGENTS.md` của repo; file này chỉ nói cách đi qua quy trình.

## Hỏi ai

- **Được giao qua Orca** (prompt có Task/Dispatch): câu hỏi cần người dùng quyết thì gửi coordinator bằng lệnh `ask` của Orca rồi dừng lượt, theo preamble của worker. Gộp các câu cùng lúc, mỗi câu có bối cảnh ngắn, các lựa chọn, đánh đổi và đề xuất của bạn, để coordinator chuyển nguyên cho người dùng. Brand, giọng văn, quyết định cũ của Project thì hỏi coordinator hoặc đọc locator Project được giao.
- **Người dùng làm trực tiếp trong repo:** hỏi người dùng thẳng, mỗi lần một câu.
- Giả định người dùng không cần biết sâu kỹ thuật: lần đầu nhắc thuật ngữ thì giải thích ngắn bằng tiếng Việt; câu hỏi nói theo hệ quả với sản phẩm, không theo tên công nghệ.

## Bước 1–2: kickoff, research, PRD

- Đọc brief và locator Project (nếu có). Chọn cấp theo bảng trong `SKILL.md`, nêu lý do một câu.
- Research: best practice của loại app này và stack phù hợp với cấp + ràng buộc của người dùng (chi phí, nơi deploy, môi trường máy hiện có). Ghi nguồn ở PRD mục Research. Cấp Gọn: vài nguồn đủ quyết, không viết báo cáo dài.
- Brainstorm: dùng Superpowers `brainstorming` để hỏi; chỉ hỏi điều thay đổi thứ sẽ build. Kết quả ghi vào `docs/PRD.md` theo `assets/PRD.md`; không tạo `docs/superpowers/specs/` song song.
- Cập nhật `AGENTS.md` mục Dự án: trỏ PRD, cấp quy trình, cổng hiện tại.

## Bước 3: plan → G1

- Viết `IMPLEMENTATION_PLAN.md` theo `assets/IMPLEMENTATION_PLAN.md`: giai đoạn → checkbox, mỗi checkbox là một kết quả kiểm được (không phải một hành động mơ hồ). Task đầu tiên của plan đầu tiên tạo `scripts/check.sh` nếu chưa có.
- Trình G1: tóm tắt PRD (làm gì, cho ai, phạm vi, stack + lý do), số giai đoạn/checkbox, điều chưa chốt, đề xuất có cần OpenDesign không. Chưa qua G1 thì chưa code.

## Bước 4: UI/UX → G2

- Brainstorm UI với người dùng (cảm giác, tham khảo thích/ghét, màn hình chính). UX flow tự research và dựng: luồng người dùng, trạng thái rỗng/lỗi/đang tải, mobile.
- Thay đổi về phạm vi hoặc luồng thì cập nhật PRD/plan, nói rõ chỗ đổi.
- Viết `docs/opendesign/MASTER_PROMPT.md`: mục tiêu trang/app, khán giả, cấu trúc màn hình/section, nội dung thật (không lorem ipsum khi đã có copy), brand/visual, tham khảo, ràng buộc kỹ thuật (stack, component, responsive), yêu cầu export. Ghi rõ người dùng cần dán kèm `docs/PRD.md`.
- Trình G2: đường dẫn prompt + cách người dùng chạy (dán prompt, đính kèm PRD, export zip, gửi lại).

## Bước 5: merge export + code

- Nhận zip: giải nén ra thư mục tạm ngoài Git, đối chiếu với PRD/plan, đưa vào cấu trúc stack đã chọn (component/asset/token), bỏ file thừa của công cụ. Lệch giữa thiết kế và PRD → hỏi trước khi chọn một bên.
- Code theo plan; mỗi checkbox xong khi `scripts/check.sh` pass và có commit. Tick checkbox cùng commit đó. Phát sinh việc ngoài plan → thêm checkbox trước khi làm.

## Bước 6: test → G3

- Viết `TEST_PLAN.md` theo `assets/TEST_PLAN.md`. Cấp Gọn: checklist chức năng chính + một lượt đi thử trên desktop và mobile viewport. Cấp Đầy đủ: chức năng, UI (bố cục, responsive, trạng thái), UX (luồng chính đi trọn, lỗi có lối ra), đi thử như người dùng thật.
- Đi thử bằng trình duyệt theo ranh giới trong `AGENTS.md` (`bu-headless` cho trang công khai, trình duyệt Orca profile `Agent` cho `localhost`, Playwright devDependency cho E2E lặp lại). Ghi kết quả, ảnh chụp, lỗi.
- Trình G3: bảng đạt/chưa đạt, lỗi còn mở, cách người dùng tự thử (URL/lệnh), điều chưa kiểm chứng.

## Bước 7: vòng sửa

- Lỗi → checkbox mới trong plan (giai đoạn "Sửa sau test"), sửa, chạy lại ca test liên quan, cập nhật `TEST_PLAN.md`.
- Tính năng mới không có trong PRD → đề xuất sửa PRD (G4), chờ duyệt rồi mới thêm vào plan.

## Báo cáo tại mỗi cổng / `worker_done`

Ngắn, theo thứ tự: kết quả + đường dẫn file; checkbox đã tick / còn lại; lệnh kiểm tra đã chạy và kết quả; điều chưa kiểm chứng; quyết định cần người dùng. Không dán log dài hay nhắc lại cả PRD.
