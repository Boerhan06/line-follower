# ESP32-S3 Line Follower + Pemadam Api + Dashboard Vanilla JS

Proyek ini berisi firmware **ESP32-S3** (Arduino IDE, tanpa library eksternal tambahan) untuk robot line follower pemadam api, lengkap dengan **dashboard web Vanilla HTML/CSS/JS** dan **simulator lokal Node.js** agar bisa langsung dijalankan dan diuji di komputer sebelum upload ke board.

## Struktur Folder

- `firmware/line_follower_esp32s3/` — Sketch Arduino siap upload ke ESP32-S3:
  - `line_follower_esp32s3.ino` — Loop kontrol 100 Hz (PID line follower, auto-extinguish api, manual watchdog, WebServer REST API)
  - `config.h` — Konfigurasi pin GPIO, Wi-Fi AP, polaritas sensor, dan parameter default
  - `motor_tb6612.h` — Driver TB6612FNG untuk 2x motor N20 (kompatibel ESP32 Arduino Core 2.x & 3.x)
  - `sensors.h` — Pembacaan 5-channel sensor garis IR, sensor api (digital/analog), dan kontrol PWM MOSFET kipas
  - `dashboard.h` — Versi tertanam (`PROGMEM`) dari dashboard web
- `dashboard/` — Sumber dashboard web Vanilla HTML/CSS/JS (`index.html`, `styles.css`, `app.js`)
- `docs/WIRING.md` & `docs/wiring-diagram.svg` — Panduan & gambar diagram wiring lengkap
- `sim-server.js` — Server simulator lokal (Node.js) untuk mencoba dashboard & logika kontrol di PC

## Wiring Pinout ESP32-S3 SuperMini (100% Pin Luar: GPIO 1–13)

Semua pin menggunakan **pin luar ESP32-S3 SuperMini (`GPIO 1` s/d `GPIO 13`)** tanpa perlu menyolder pad dalam. Pin `STBY` TB6612FNG di-jumper langsung ke `3V3`.

| Komponen | Pin Modul | GPIO ESP32-S3 SuperMini | Catatan |
|---|---|---|---|
| **TB6612FNG (Motor Kiri N20 A)** | `PWMA` | `GPIO 8` | PWM 20 kHz |
| **TB6612FNG (Motor Kiri N20 A)** | `AIN1` | `GPIO 9` | Arah motor kiri |
| **TB6612FNG (Motor Kiri N20 A)** | `AIN2` | `GPIO 10` | Arah motor kiri |
| **TB6612FNG (Standby)** | `STBY` | **`3V3`** | Jumper langsung ke `VCC`/`3V3` |
| **TB6612FNG (Motor Kanan N20 B)** | `BIN1` | `GPIO 11` | Arah motor kanan |
| **TB6612FNG (Motor Kanan N20 B)** | `BIN2` | `GPIO 12` | Arah motor kanan |
| **TB6612FNG (Motor Kanan N20 B)** | `PWMB` | `GPIO 13` | PWM 20 kHz |
| **Sensor Garis IR (5 Channel)** | `S1..S5` | `GPIO 1, 2, 3, 4, 5` | Kiri jauh (`S1`) ke kanan jauh (`S5`) |
| **Sensor Api (Flame Sensor)** | `DO` / `AO` | `GPIO 6` | Default digital `DO` (aktif LOW) |
| **MOSFET Kipas Pemadam** | `Gate` | `GPIO 7` | Resistor gate 220 ohm + pulldown 10k ohm ke GND + diode flyback |

> **Catatan Daya:** Hubungkan `VM` TB6612FNG dan positif kipas ke suplai baterai (misal LiPo 2S 7.4V atau sesuai rating N20 & kipas), `VCC` logika TB6612FNG ke `3.3V` ESP32-S3, dan pastikan semua **GND disatukan (common ground)**.

## Cara Menjalankan Simulator Lokal (Di Komputer Ini)

```bash
npm start
```

Atau untuk mode auto-reload saat mengedit kode:

```bash
npm run dev
```

Lalu buka browser ke `http://127.0.0.1:3000`.
Kamu bisa mencoba:
- Mode **Auto** (simulasi mengikuti garis + tombol **Simulasi Api** untuk menguji rem otomatis dan kipas MOSFET).
- Mode **Manual** (tahan tombol D-Pad atau tekan `W A S D` / tombol panah, `Spasi` untuk berhenti).
- Toggle **Kipas MOSFET** + slider daya PWM.
- Tuning **Kp / Ki / Kd / Base PWM** dan tombol **Berhenti Darurat**.

## Cara Upload ke ESP32-S3 (Arduino IDE)

1. Buka `firmware/line_follower_esp32s3/line_follower_esp32s3.ino` di **Arduino IDE**.
2. Pilih Board: **ESP32S3 Dev Module** (pastikan board package `esp32` by Espressif sudah terpasang).
3. Pilih COM Port ESP32-S3, lalu klik **Upload**.
4. Setelah aktif, sambungkan HP/Laptop ke Wi-Fi **`LineFollower-S3`** (password: `12345678`).
5. Buka browser ke **`http://192.168.4.1`**.
