# Panduan Kendali Stick PlayStation (PS3 / PS4 / PS5) — Mobil Elmo

Dashboard **Mobil Elmo Cockpit** (`http://localhost:3001`) sudah mendukung kendali langsung menggunakan **Stick PlayStation** (DualShock 4, DualSense PS5, PS3/USB Gamepad standar) lewat **HTML5 Gamepad API** bawaan browser (Chrome / Edge), tanpa perlu install aplikasi tambahan!

---

## Cara Menyambungkan Stick PS ke Laptop

1. **Via Kabel USB (Paling Cepat):** Colok langsung kabel USB Stick PS4/PS5/USB ke laptop.
2. **Via Bluetooth (Wireless):**
   - **PS4 (DualShock 4) / PS5 (DualSense):** Tekan & tahan tombol **`SHARE` (Create) + `PS`** bersamaan selama ~3 detik sampai lampu stick berkedip cepat.
   - Buka **Settings -> Bluetooth & devices -> Add device** di Windows, lalu pilih **`Wireless Controller`**.
3. Buka **`http://localhost:3001`** di Chrome/Edge, lalu **tekan tombol apa saja** di stick — badge **`Stick PS`** berwarna hijau lime akan langsung muncul di pojok kiri atas navbar!

---

## Peta Tombol Stick PlayStation

### 1. Kendali Arah & Gas (Mengemudi)

| Tombol Stick PS | Fungsi pada Mobil Elmo | Catatan |
|---|---|---|
| **`R2`** (Trigger Kanan) | **Gas Maju (Analog)** | Semakin dalam ditekan, semakin kencang kecepatan PWM-nya (`60`–`255`)! |
| **`L2`** (Trigger Kiri) | **Mundur (Analog)** | Semakin dalam ditekan, semakin cepat mundurnya. |
| **Analog Kiri (L3)** atau **D-Pad (`↑ ↓ ← →`)** | **Maju / Mundur / Belok Kiri / Belok Kanan** | Ikon panah di peta proyeksi kiri ikut berputar real-time mengikuti rotasi mobil. |
| **`✕` (Silang / Cross)** | **Rem / Stop** | Menghentikan kedua motor N20. |

### 2. Tombol Aksi & Fitur Kokpit

| Tombol Stick PS | Fungsi pada Mobil Elmo |
|---|---|
| **`◯` (Lingkaran / Circle)** | **Emergency Stop** (rem motor & matikan kipas seketika) |
| **`△` (Segitiga / Triangle)** | **Nyalakan / Matikan Kipas** (`100%` PWM) |
| **`☐` (Kotak / Square)** | **Ganti Mode Operasi** (`Siaga` -> `Auto` -> `Manual`) |
| **`R1`** | **Tambah Kecepatan Manual PWM (`+20`)** |
| **`L1`** | **Kurangi Kecepatan Manual PWM (`-20`)** |
| **`SHARE` / `SELECT`** | **Reset Jejak Peta Perjalanan** |
| **`OPTIONS` / `START`** | **Nyalakan / Matikan Musik Backsound** |

---

## Tips Pemakaian
- Jika stick belum terdeteksi saat halaman baru dibuka, cukup **tekan salah satu tombol (misal `✕` atau `R1`)** di stick agar browser mengaktifkan Gamepad API.
- Saat tombol arah atau `R2` dilepas, mobil otomatis berhenti dengan aman (ada *safety watchdog* di firmware ESP32-S3).
- Semua sound effect (suara gas mesin, kipas, klik, dan alarm emergency) otomatis ikut aktif saat dikendalikan lewat Stick PS!
