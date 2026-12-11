# Protokol Komunikasi: Kenapa Pakai HTTP & WebSocket (Bukan MQTT)?

Dokumen ini menjelaskan pengertian **HTTP**, **WebSocket**, dan **MQTT**, serta alasan teknis kenapa robot **Mobil Elmo** dan **V17 Kp+** menggunakan **HTTP (Port 80)** dan **WebSocket (Port 81)** alih-alih MQTT.

---

## 1. Pengertian Singkat

### A. HTTP (*HyperText Transfer Protocol*) — Port `80`
- **Analogi:** Seperti **kirim surat / chat sekali tanya-jawab**. Setiap kali browser mau tahu status sensor atau kirim perintah belok, browser membuka koneksi ke ESP32, kirim permintaan (`GET` / `POST`), ESP32 membalas data JSON, lalu koneksi **ditutup**.
- **Dipakai di:**
  - **Firmware V17 Kp+** (`firmware/v17_kp_plus_ota/v17_kp_plus_ota.ino`): murni memakai **HTTP port 80** (`http://192.168.4.1`) untuk:
    - Menampilkan halaman web bawaan (`/`).
    - Mengirim & membaca data dashboard Next.js (`/api/status`, `/api/control`, `/api/mode`, `/api/pid`, `/api/line-config`, `/api/line-calibrate`, `/api/fan`, `/api/estop`).
    - Upload firmware lewat Wi-Fi OTA (`/update` & `/api/ota`).
  - **Firmware Mobil Elmo** (`line_follower_esp32.ino` & `line_follower_esp32s3.ino`): sebagai jalur utama HTTP + *fallback* jika WebSocket tidak tersedia.

### B. WebSocket — Port `81`
- **Analogi:** Seperti **telepon yang terus tersambung**. Browser dan ESP32 hanya melakukan *handshake* sekali di awal, setelah itu jalur tetap terbuka (*persistent*). Data bisa dikirim bolak-balik dua arah seketika tanpa perlu buka-tutup koneksi berulang-ulang.
- **Dipakai di:**
  - **Firmware Mobil Elmo** (`line_follower_esp32.ino` & `line_follower_esp32s3.ino`) lewat `ws_server.h` di **port `81`** (`ws://192.168.4.1:81`).
  - Digunakan saat Next.js lokal (`http://localhost:3001`) terhubung ke ESP32 agar kendali manual (joystick, WASD, stick PS) dan **Emergency Stop** terasa instan (~5–15 ms), serta ESP32 bisa mendorong data sensor ke browser tanpa ditanya berulang kali.

### C. MQTT (*Message Queuing Telemetry Transport*)
- **Analogi:** Seperti **papan pengumuman di kantor pos (Broker)**. Robot tidak bicara langsung ke HP/laptop; keduanya harus sama-sama terhubung ke satu server perantara bernama **MQTT Broker** (misal Mosquitto atau EMQX di internet), lalu saling kirim pesan lewat *topic* (misal `robot/motor`, `robot/sensor`).

---

## 2. Alur Komunikasi di Proyek Ini

```mermaid
flowchart LR
    UI["Dashboard Next.js / Browser HP"]
    V17["ESP32 V17 Kp+ (Port 80 HTTP)"]
    ELMO["ESP32 Mobil Elmo (Port 81 WS + Port 80 HTTP)"]

    UI -- "HTTP GET/POST (Status, Analog, Kalibrasi, OTA)" --> V17
    UI -- "WebSocket ws://...:81 (Kontrol cepat & stream)" --> ELMO
    UI -. "Fallback HTTP :80 jika WS putus" .-> ELMO
```

---

## 3. Kenapa Pakai HTTP & WebSocket, Bukan MQTT?

1. **Jalan 100% Offline Tanpa Internet & Tanpa Server Tambahan**
   - ESP32 membuat Wi-Fi Access Point sendiri (`LineFollower-ESP32`, IP `192.168.4.1`).
   - Jika pakai MQTT, wajib ada **MQTT Broker** yang selalu menyala (di internet atau laptop/Raspberry Pi). Saat lomba atau tes lapangan tanpa internet, koneksi MQTT tidak bisa jalan kecuali membawa broker sendiri.
   - Dengan HTTP & WebSocket langsung di ESP32, HP/laptop tinggal konek ke Wi-Fi robot dan langsung jalan.

2. **Browser Tidak Bisa Konek MQTT TCP Biasa Secara Langsung**
   - Browser (Chrome/Safari/Next.js) pada dasarnya hanya mendukung **HTTP/HTTPS** dan **WebSocket (`ws://`/`wss://`)**, bukan socket MQTT murni (`tcp://1883`).

3. **Kebutuhan Fitur Web Bawaan & OTA**
   - Halaman kontrol darurat `http://192.168.4.1` dan fitur update firmware tanpa kabel (`POST /api/ota`) memang berjalan di atas **HTTP**. Jadi server HTTP di port `80` wajib ada.

4. **Latensi Rendah untuk Kontrol Manual & Emergency Stop**
   - Di komunikasi 1-lawan-1 (1 laptop/HP $\leftrightarrow$ 1 robot), **WebSocket** langsung dari browser ke ESP32 lebih cepat daripada MQTT karena tidak perlu memutar lewat perantara broker terlebih dahulu.

---

## 4. Perbandingan Ringkas

| Aspek | HTTP (Port `80`) | WebSocket (Port `81`) | MQTT |
| :--- | :--- | :--- | :--- |
| **Cara kerja** | Buka koneksi $\rightarrow$ Request $\rightarrow$ Tutup | Koneksi terbuka terus (2 arah) | Lewat server perantara (**Broker**) |
| **Butuh server tambahan?** | Tidak (langsung di ESP32) | Tidak (langsung di ESP32) | **Ya** (butuh MQTT Broker) |
| **Kecepatan kontrol manual** | Cukup (~30–120 ms per request) | **Sangat cepat** (~5–20 ms) | Cepat di LAN, tergantung internet di Cloud |
| **Bisa buka web UI & upload OTA?** | **Ya** | Tidak untuk halaman HTML/multipart | Tidak |
| **Cocok untuk** | Web UI bawaan ESP32, V17 Kp+, OTA | Joystick real-time, stream sensor cepat | Kontrol jarak jauh via internet / banyak robot sekaligus |

---

## 5. Kapan Baru Perlu MQTT?
MQTT baru relevan jika nanti robot ingin dikontrol **dari jarak jauh lewat internet** (beda kota/jaringan) atau jika ingin memantau **banyak robot sekaligus** ke satu dashboard cloud terpusat. Untuk robot line follower & pemadam api jarak dekat di arena lokal, kombinasi **HTTP + WebSocket** adalah pilihan paling ringan, cepat, dan praktis.
