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
- Tạo lớp học, tự động sinh mã mời (`invite_code`), tham gia nhiều lớp học bằng mã mời, nút **Rời lớp** và bấm logo `VeloClass` để quay về trang chủ danh sách lớp.

### Module B: Phòng học ảo Thời gian thực (Node.js + Next.js)
- **Đa camera & Chia sẻ màn hình WebRTC (Tối ưu cho lớp đông):**
  - Kết nối `RTCPeerConnection` đa người dùng (`useWebRTC`) qua signaling Socket.io (`webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate`), tách riêng luồng Camera + Mic và luồng Share Screen.
  - **Lưới Camera lớp học phân trang (8 ô/trang):** Hiển thị đồng thời camera của Giảng viên và các học viên, hỗ trợ ghim (Pin) lên sân khấu chính và giữ âm thanh liên tục khi chuyển trang.
  - **Tự động điều chỉnh chất lượng/băng thông theo sĩ số:** `720p @ 1.2Mbps` (≤ 4 người), `360p @ 450kbps` (5–12 người), `240p @ 180kbps` (> 12 người).
- **Điều khiển Media & Chia sẻ màn hình chi tiết:** Bật/tắt mic, camera; hỗ trợ `getDisplayMedia` cho phép chọn chia sẻ **Entire Screen**, **App Window**, hoặc **Browser Tab** kèm tùy chọn chia sẻ âm thanh hệ thống.
- **Bảng vẽ tương tác đè trên màn hình (Annotation Overlay):** Nút bật/tắt chế độ bút vẽ (`Bút vẽ` / `Đang vẽ`), bút vẽ tự do (chỉnh màu, độ dày), bút nhớ dòng (Highlighter), con trỏ Laser tự mờ sau 2 giây, hình học (Chữ nhật, Tròn, Mũi tên), chèn Text, Tẩy, Undo/Redo, Clear All và nút khóa/mở quyền vẽ của học viên dành riêng cho Giảng viên.
- **Fullscreen Stage & Zoom/Pan (Tối ưu cho Mobile/Tablet):**
  - Nút **Fullscreen** phóng to toàn bộ khung Stage (bao gồm cả video/màn hình chia sẻ, lớp bảng vẽ `AnnotationCanvas` và sticker bay nổi).
  - Bộ điều khiển **Zoom / Pan** (`1x`, `1.5x`, `2x`, tăng/giảm `1x–3x`, nút Reset), hỗ trợ kéo để di chuyển vùng xem khi phóng to và thao tác **pinch-to-zoom** bằng 2 ngón tay trên điện thoại/máy tính bảng mà vẫn giữ chuẩn tỷ lệ nét vẽ.
- **Sticker & Biểu cảm bay:** Gửi emoji (`👍`, `❤️`, `🎉`, `❓`, `👏`, `🔥`) hiển thị nổi đồng bộ cho toàn bộ phòng học.
- **Chat 2 chế độ (Dual-Mode Chat) có thể thu gọn:** Khung chat dạng drawer đóng/mở linh hoạt kèm huy hiệu đếm tin nhắn chưa đọc:
  - *Public Class Chat:* Hỗ trợ render công thức toán học LaTeX (`$...$`, `$$...$$`) qua KaTeX.
  - *Private 1-on-1 DM:* Chọn từng người tham gia để nhắn riêng, định tuyến bảo mật qua Socket ID kèm huy hiệu đếm tin nhắn chưa đọc.

### Module C: LaTeX-to-Interactive Quiz Engine
- **Tải mẫu đề `.tex` chuẩn (`Download .tex Template`):** Giảng viên có thể tải trực tiếp file mẫu `veloclass-quiz-template.tex` ngay tại giao diện Quiz Engine để soạn đề theo đúng cú pháp của hệ thống.
- **Custom LaTeX Parser:** Bộ phân tích cân bằng ngoặc `{...}` trong `backend-python/app/services/latex_parser.py` xử lý chính xác câu hỏi, `[points=...]`, `\choice{...}{...}`, `\answer{...}`, `\explanation{...}`, công thức lồng nhau (`\frac`, `\left...\right`, `\int`, `\mathbb{Z}`), bỏ qua comment `%` nhưng giữ nguyên `\%`, và báo lỗi chi tiết khi sai cú pháp.
- **Thi trực tiếp & Chấm điểm tự động:** Đếm ngược thời gian, tự động chấm điểm khi nộp bài, cập nhật **Leaderboard** tức thì và hiển thị lời giải từng bước bằng KaTeX.
- **Biên dịch TikZ sang SVG (`tikz_compiler.py`):** Tự động biên dịch khối `\begin{tikzpicture}...\end{tikzpicture}` sang `.svg` bằng `pdflatex` + `pdf2svg`/`dvisvgm` (khi máy chủ có bộ TeX) và hiển thị trực tiếp trong câu hỏi, fallback an toàn khi thiếu công cụ TeX.
- **Ngân hàng câu hỏi & Trộn mã đề tự động (`question_bank.py`, `exam_shuffler.py`):** Nạp câu hỏi từ `.tex` theo môn/chương/độ khó (`EASY`/`MEDIUM`/`HARD`), chọn câu hỏi, trộn thứ tự câu & đáp án `A/B/C/D` (tự cập nhật đáp án đúng) để tạo nhiều mã đề Live Quiz hoặc tải file `.tex` (hỗ trợ xuất `.pdf` khi có `pdflatex`).

### Module D: Kho tài liệu & Hỏi đáp phân cấp
- Upload tài liệu/PDF phân theo `module_name` bằng nút chọn file hoặc **kéo thả trực tiếp (Drag & Drop)** nhiều file cùng lúc; xem PDF trực tiếp (`inline`) trên trình duyệt (`<iframe>`) và hỗ trợ **xoá tài liệu** (kèm bình luận & file lưu trữ) dành cho Giảng viên.
- Hệ thống bình luận đa cấp (nested replies), nút upvote hữu ích và huy hiệu **Verified Answer** do Giảng viên xác nhận.

### Module E: Tính năng EdTech mở rộng
- **Hand-Raise Queue & Participation Tracker:** Hàng đợi giơ tay theo thứ tự thời gian và cộng điểm tương tác (`engagementScore`).
- **Live Quick Polls:** Tạo bình chọn nhanh trong giờ học và cập nhật kết quả trực tiếp.
- **Breakout Rooms:** Chia nhóm học viên tự động, gửi thông báo broadcast tới các phòng và đóng tất cả phòng nhóm.
- **Ghi hình cục bộ:** Ghi lại luồng media hiện tại bằng `MediaRecorder` và tải về file `.webm`.

### Kiểm thử tự động đã vượt qua
- **Python (`pytest`):** 10/10 test cases pass — bao gồm kiểm thử thực tế với file `edu-test.tex`, luồng E2E API, telemetry/analytics pipeline, TikZ-to-SVG compiler (mocked TeX) và Ngân hàng câu hỏi / trộn mã đề.
- **Node.js (`jest` + `socket.io-client`):** 3/3 test cases pass — kiểm tra Public/Private chat routing, khóa quyền vẽ và dọn dẹp state phòng.
- **Frontend (`vitest` + `tsc --noEmit` + `next build`):** 4/4 component/flow tests pass, kiểm tra strict TypeScript và build production thành công.

---

## 3. Những gì còn chưa hoàn thiện / Giới hạn hiện tại

1. **WebRTC hiện đang chạy mô hình Mesh (chưa có Mediasoup SFU):**
   - Đã hỗ trợ kết nối `RTCPeerConnection` đa người dùng, lưới camera phân trang và tự động giảm bitrate theo sĩ số trên UI, nhưng chưa tích hợp **Mediasoup SFU** phía server để chịu tải hàng chục luồng HD đồng thời ở quy mô lớn.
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

### Chạy toàn bộ dự án cục bộ (không cần Docker)
Mặc định `backend-python` dùng SQLite (`veloclass.db`) và lưu file cục bộ (`./storage`), `backend-node` chạy bộ nhớ trong (`RoomStore`), nên có thể chạy trực tiếp bằng 3 terminal:

```bash
# Terminal 1 — Python Core API (cổng 8000)
cd backend-python
.venv\Scripts\activate      # macOS/Linux: source .venv/bin/activate
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000

# Terminal 2 — Node.js Realtime Server (cổng 4000)
cd backend-node
npm start

# Terminal 3 — Next.js Frontend (cổng 3000)
cd frontend
npm run dev                 # hoặc: npm run build && npm run start
```

Sau khi cả 3 dịch vụ khởi động:
- **Frontend:** `http://localhost:3000`
- **Python Core API (Swagger):** `http://localhost:8000/docs` (health: `http://localhost:8000/health`)
- **Node.js Realtime Server:** `http://localhost:4000/health`

### Cài đặt & Test từng service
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
