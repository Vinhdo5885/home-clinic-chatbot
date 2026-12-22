# Home&Clinic - Chatbot

Chatbot hướng dẫn thao tác từng bước cho VNPT Home&Clinic (homeclinic.vncare.vn), phát triển bởi **VINHDH - VNPT HCM**. Bản hiện tại: **0.7.5-test**.

## Tải về

- Chrome: https://github.com/Vinhdo5885/home-clinic-chatbot/releases/latest/download/Home-Clinic-Chatbot-Chrome.zip
- Edge: https://github.com/Vinhdo5885/home-clinic-chatbot/releases/latest/download/Home-Clinic-Chatbot-Edge.zip
- Cốc Cốc: https://github.com/Vinhdo5885/home-clinic-chatbot/releases/latest/download/Home-Clinic-Chatbot-CocCoc.zip

Giải nén ZIP, mở trang quản lý tiện ích của trình duyệt, bật chế độ nhà phát triển, chọn "Tải tiện ích đã giải nén" và trỏ vào thư mục vừa giải nén.

## Tính năng

- Hướng dẫn **Bước 1, Bước 2...** ngắn gọn theo nhãn menu/tab/nút thật trên homeclinic.vncare.vn; trường bắt buộc nói "các ô có dấu * là bắt buộc".
- Đang ở đúng màn hình thì bỏ bước bấm menu, bắt đầu từ thao tác trên màn hình đó.
- Highlight từng cấp menu, Smart Menu, chip "Đọc lỗi màn hình" (bấm mới đọc popup lỗi), hàng chờ câu chưa trả lời trên máy, cấu hình AI do người dùng tự nhập key.
- Bot chỉ lấy ngữ cảnh từ câu hỏi/hội thoại trong panel, không tự đọc nội dung/dữ liệu trang; ngoại lệ: đọc nhãn menu khi bấm Highlight và popup lỗi khi bấm chip Đọc lỗi màn hình.
- Tự báo bản mới qua `version.json` trên nhánh main của repo này.

## Ảnh trong repo (.b64)

Ảnh binary của addon (`extension/*.png`, `extension/*.webp`: icon, logo, mascot) được lưu trong repo dưới dạng text base64 cùng tên + đuôi `.b64` (ví dụ `icon128.png.b64`, `mascot-idle.webp.b64`), vì kênh đẩy snapshot lên GitHub chỉ truyền được UTF-8 text. Trong repo không có file PNG/WebP gốc.

- Workflow Release (`.github/workflows/release.yml`) tự giải mã mọi `extension/*.b64` về file ảnh gốc trước khi đóng 3 ZIP Chrome/Edge/Cốc Cốc, và loại `*.b64` khỏi ZIP — ZIP phát hành chỉ chứa ảnh gốc như bình thường.
- Muốn chạy addon từ source repo này ở máy local, giải mã trước rồi mới "Tải tiện ích đã giải nén" trỏ vào thư mục `extension/`:

  ```bash
  for f in extension/*.b64; do base64 -d "$f" > "${f%.b64}"; done
  ```

- File ảnh đã giải mã (`extension/*.png`, `extension/*.webp`) nằm trong `.gitignore`, không commit binary; khi đổi ảnh, mã hóa lại thành `.b64` tương ứng (`base64 -w 76 icon128.png > icon128.png.b64`) rồi commit file `.b64`.

## Lưu ý bảo mật

Nội dung Admin/cấu hình trong source ở dạng rõ; Authenticator chỉ che giao diện chat, không phải bảo vệ thật cho source. Không gửi mật khẩu/khóa cấu hình qua chat. Repo không chứa dữ liệu bệnh nhân hay secret.
