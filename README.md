# VeloClass — Nền tảng E-Learning Tương tác Thế hệ Mới

**VeloClass** là ứng dụng web học tập trực tuyến thời gian thực theo kiến trúc modular monorepo, kết hợp hội nghị truyền hình, bảng vẽ tương tác đồng bộ trên màn hình chia sẻ, hệ thống sinh đề trắc nghiệm tự động từ file LaTeX (`.tex`) và kho tài liệu hỏi đáp phân cấp.

---

## 1. Kiến trúc hệ thống

- **`frontend/`**: Next.js 14 (App Router), TypeScript (`strict`), Tailwind CSS, Zustand, KaTeX, Socket.io Client, HTML5 Canvas Annotation Overlay.
- **`backend-python/`**: FastAPI, SQLAlchemy (Async), Pydantic v2, JWT RBAC (`INSTRUCTOR` / `STUDENT`), Custom Brace-Balanced LaTeX Parser (`app/services/latex_parser.py`).
- **`backend-node/`**: Express, Socket.io, WebRTC Signaling, Dual-Mode Chat, Canvas Sync & Permission Lock, Hand-Raise Queue, Quick Polls, Breakout Rooms.
- **`docker-compose.yml`**: Cấu hình điều phối PostgreSQL 16, Redis 7, MinIO, Python Core API, Node.js Realtime Server và Next.js Frontend.

---

## 2. Những gì đã hoàn thành (v1.0)

### Module A: Xác thực & Quản lý lớp học (Python FastAPI)
- Đăng ký, đăng nhập, làm mới token với **JWT (Access + Refresh token)** và mật khẩu băm PBKDF2-HMAC-SHA256.
- Phân quyền chặt chẽ (**RBAC**) giữa `INSTRUCTOR` (Giảng viên) và `STUDENT` (Học viên).
- Tạo lớp học, tự động sinh mã mời (`invite_code`), tham gia lớp bằng mã mời.

### Module B: Phòng học ảo Thời gian thực (Node.js + Next.js)
- **Điều khiển Media & Chia sẻ màn hình chi tiết:** Bật/tắt mic, camera; hỗ trợ `getDisplayMedia` cho phép chọn chia sẻ **Entire Screen**, **App Window**, hoặc **Browser Tab** kèm tùy chọn chia sẻ âm thanh hệ thống.
- **Bảng vẽ tương tác đè trên màn hình (Annotation Overlay):** Bút vẽ tự do (chỉnh màu, độ dày), bút nhớ dòng (Highlighter), con trỏ Laser tự mờ sau 2 giây, hình học (Chữ nhật, Tròn, Mũi tên), chèn Text, Tẩy, Undo/Redo, Clear All và nút khóa/mở quyền vẽ của học viên dành riêng cho Giảng viên.
- **Sticker & Biểu cảm bay:** Gửi emoji (`👍`, `❤️`, `🎉`, `❓`, `👏`, `🔥`) hiển thị nổi đồng bộ cho toàn bộ phòng học.
- **Chat 2 chế độ (Dual-Mode Chat):**
  - *Public Class Chat:* Hỗ trợ render công thức toán học LaTeX (`$...$`, `$$...$$`) qua KaTeX.
  - *Private 1-on-1 DM:* Chọn từng người tham gia để nhắn riêng, định tuyến bảo mật qua Socket ID kèm huy hiệu đếm tin nhắn chưa đọc.

### Module C: LaTeX-to-Interactive Quiz Engine
- **Custom LaTeX Parser:** Bộ phân tích cân bằng ngoặc `{...}` trong `backend-python/app/services/latex_parser.py` xử lý chính xác câu hỏi, `[points=...]`, `\choice{...}{...}`, `\answer{...}`, `\explanation{...}`, công thức lồng nhau (`\frac`, `\left...\right`, `\int`, `\mathbb{Z}`), bỏ qua comment `%` nhưng giữ nguyên `\%`, và báo lỗi chi tiết khi sai cú pháp.
- **Thi trực tiếp & Chấm điểm tự động:** Đếm ngược thời gian, tự động chấm điểm khi nộp bài, cập nhật **Leaderboard** tức thì và hiển thị lời giải từng bước bằng KaTeX.

### Module D: Kho tài liệu & Hỏi đáp phân cấp
- Upload tài liệu/PDF phân theo `module_name`, xem trực tiếp trên trình duyệt (`<iframe>`).
- Hệ thống bình luận đa cấp (nested replies), nút upvote hữu ích và huy hiệu **Verified Answer** do Giảng viên xác nhận.

### Module E: Tính năng EdTech mở rộng
- **Hand-Raise Queue & Participation Tracker:** Hàng đợi giơ tay theo thứ tự thời gian và cộng điểm tương tác (`engagementScore`).
- **Live Quick Polls:** Tạo bình chọn nhanh trong giờ học và cập nhật kết quả trực tiếp.
- **Breakout Rooms:** Chia nhóm học viên tự động, gửi thông báo broadcast tới các phòng và đóng tất cả phòng nhóm.
- **Ghi hình cục bộ:** Ghi lại luồng media hiện tại bằng `MediaRecorder` và tải về file `.webm`.

### Kiểm thử tự động đã vượt qua
- **Python (`pytest`):** 4/4 test cases pass — bao gồm kiểm thử thực tế với file `edu-test.tex` (3 câu hỏi, tổng 3.5 điểm) và luồng E2E API.
- **Node.js (`jest` + `socket.io-client`):** 3/3 test cases pass — kiểm tra Public/Private chat routing, khóa quyền vẽ và dọn dẹp state phòng.
- **Frontend (`vitest` + `tsc --noEmit` + `next build`):** 3/3 component/flow tests pass, kiểm tra strict TypeScript và build production thành công.

---

## 3. Những gì còn chưa hoàn thiện / Giới hạn hiện tại

1. **WebRTC Multi-Peer Media Mesh / SFU chưa hoàn chỉnh trên UI:**
   - Server Node.js đã có đầy đủ sự kiện signaling (`webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate`), tuy nhiên ở frontend mới kết nối luồng video/screen cục bộ (`localStream`) và chưa khởi tạo vòng lặp `RTCPeerConnection` đa điểm hoặc tích hợp **Mediasoup SFU** để hiển thị đồng thời nhiều luồng camera của học viên khác.
2. **Lưu trữ trạng thái Real-time & Background Task đang chạy In-Memory:**
   - `backend-node` đang dùng `RoomStore` trong bộ nhớ RAM (chưa kết nối Redis Pub/Sub Adapter để scale ngang nhiều instance).
   - `backend-python` mới dùng `StorageService` lưu file trên local filesystem; kết nối **MinIO/S3** và worker **Celery** mới ở mức cấu hình hạ tầng trong `docker-compose.yml`.
3. **Ghi hình & Tóm tắt buổi học tự động:**
   - Ghi hình hiện tại thực hiện ở phía client (`MediaRecorder` tải file `.webm` về máy), chưa có pipeline upload tự động lên server/MinIO và chưa tích hợp AI (Whisper/LLM) để sinh bản tóm tắt `summary_markdown` tự động cho `SessionArchive`.
4. **Hỗ trợ TikZ trong LaTeX:**
   - Parser giữ nguyên khối `\begin{tikzpicture}...\end{tikzpicture}` trong JSON, nhưng KaTeX trên trình duyệt không render trực tiếp đồ họa TikZ thành hình ảnh.
5. **Kiểm thử Docker & Playwright E2E:**
   - Do môi trường máy phát triển chưa cài đặt Docker và Playwright browser binary, `docker-compose up --build` và test E2E trên trình duyệt thật (WebRTC stream thật) chưa được thực thi trực tiếp.

---

## 4. Cần cải thiện gì thêm cho phiên bản sau (Roadmap v2.0)

- **Nâng cấp WebRTC lên Mediasoup SFU:** Triển khai `mediasoup` worker trên `backend-node` kèm lưới video đa người dùng (Active Speaker detection, Simulcast tự động giảm độ phân giải khi mạng yếu).
- **Redis Adapter & Persistence:** Tích hợp `@socket.io/redis-adapter` và lưu lịch sử nét vẽ canvas, tin nhắn chat vào Redis để chịu tải đa node và không mất dữ liệu khi restart server.
- **MinIO Presigned URLs & Celery Workers:** Upload/download PDF qua S3/MinIO presigned URLs; dùng Celery để biên dịch trước các đoạn `tikzpicture` trong file `.tex` sang ảnh `.svg` bằng `pdflatex` + `pdf2svg`.
- **Server-side Recording & AI Session Summary:** Ghi luồng phòng học ở phía server, tự động bóc băng (speech-to-text) và tóm tắt nội dung bài giảng gắn vào `SessionArchive`.
- **Bảo mật & Trải nghiệm sản phẩm:** Xác thực JWT ngay tại handshake middleware của Socket.io, thêm rate-limiting API, và bổ sung bộ test **Playwright E2E** kiểm tra toàn bộ luồng tương tác giữa 2 trình duyệt Giảng viên – Học viên.

---

## 5. Hướng dẫn chạy dự án

### Chạy bằng Docker Compose
```bash
cp .env.example .env
docker-compose up --build
```
- Frontend: `http://localhost:3000`
- Python Core API (Swagger): `http://localhost:8000/docs`
- Node.js Realtime Server: `http://localhost:4000/health`

### Chạy & Test cục bộ từng service
```bash
# 1. Python Backend
cd backend-python
python -m venv .venv
.venv\Scripts\activate      # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
pytest -v

# 2. Node.js Realtime Server
cd backend-node
npm install
npm test

# 3. Next.js Frontend
cd frontend
npm install
npm test
npm run build
```
