# 🐱 Mèo Ăn Mồi

Game web: mèo ăn mồi để nâng cấp thanh cấp độ trên đầu. Chơi **2–4 người cục bộ** (chung bàn phím) hoặc **online** (mỗi người một máy qua WebSocket).

---

## 1. Cài Node.js (chỉ cần cho chế độ ONLINE)

1. Vào trang https://nodejs.org → tải bản **LTS** cho Windows → mở file cài đặt và bấm **Next** đến hết.
2. Mở PowerShell hoặc CMD, gõ:
   ```
   node --version
   ```
   Nếu thấy `v18` trở lên là đã cài xong.

## 2. Chạy máy chủ online

Mở terminal tại thư mục dự án:

```
npm install
npm start
```

Mở trình duyệt: **http://localhost:3000**

### Cách chơi online
Khi mở game qua máy chủ, **màn hình nhập mã phòng hiện ra ngay** — không cần qua menu:
- **Người thứ nhất**: nhập tên → bấm **➕ Tạo phòng mới** → gửi **mã phòng** (4 ký tự) cho bạn bè.
- **Bạn bè (ở gần hay ở xa)**: mở cùng đường dẫn trên máy của họ → nhập tên + **mã phòng** → **🚪 Vào phòng**.
- Chủ phòng bấm **▶ Bắt đầu** khi có ít nhất 2 người.

### Chơi qua mạng LAN (cùng Wi-Fi)
- Tìm IP của máy chạy server: mở CMD gõ `ipconfig`, lấy dòng **IPv4** (ví dụ `192.168.1.5`).
- Bạn bè mở: `http://192.168.1.5:3000` trên máy của họ.

### Chơi qua internet (bạn ở xa)
Cách dễ nhất là dùng **ngrok** để lộ server ra internet:
1. Tải ngrok tại https://ngrok.com/download (đăng ký miễn phí lấy token, chạy `ngrok config add-authtoken <token>`).
2. Chạy server (một cửa sổ terminal): `npm start`
3. Chạy (cửa sổ khác): `ngrok http 3000`
4. ngrok cho một link công khai (vd `https://xxxx.ngrok-free.app`) → **gửi link đó cho bạn bè**.
5. Bạn bè mở link, nhập tên + **mã phòng** → chơi được dù ở đâu.

Hoặc **mở port 3000** trên router (Port Forwarding) rồi gửi IP công khai của bạn.

## 3. Chơi cục bộ (không cần Node)

Mở thẳng file `index.html` bằng trình duyệt:

- Chọn số người chơi (2–4) trên màn hình menu.
- Bấm nút **👤/🤖** bên cạnh mỗi mèo để đổi người chơi thật thành AI.
- Phím điều khiển:
  - Mèo 1: `W A S D`
  - Mèo 2: phím mũi tên
  - Mèo 3: `I J K L`
  - Mèo 4: numpad `8 4 2 6`

## Luật chơi

- Mỗi vòng 45 giây, ai ăn nhiều mồi nhất thắng vòng; thắng 2 vòng là vô địch trận.
- Ăn đủ mồi → thanh trên đầu mèo đầy → **lên cấp**: thanh rộng dần, mèo to hơn và chạy nhanh hơn.
- Mồi đặc biệt ⭐🐠 cho 3 điểm nhưng biến mất nhanh hơn.
