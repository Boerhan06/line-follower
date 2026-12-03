<div align="center">

<img src="./web-dashboard/src/app/icon.svg" alt="Logo Mobil Elmo" width="84" height="84" />

# Mobil Elmo

**Robot Line Follower & Pemadam Api berbasis ESP32-S3 SuperMini dengan Kokpit Web 3D**

![ESP32-S3](https://img.shields.io/badge/Hardware-ESP32--S3%20SuperMini-18181b?style=flat-square&logo=espressif&logoColor=c8f135)
![Next.js](https://img.shields.io/badge/Dashboard-Next.js%20%2B%20TypeScript-18181b?style=flat-square&logo=nextdotjs&logoColor=ffffff)
![Three.js](https://img.shields.io/badge/3D-Three.js-18181b?style=flat-square&logo=threedotjs&logoColor=c8f135)
![Tailwind CSS](https://img.shields.io/badge/Style-Tailwind%20CSS-18181b?style=flat-square&logo=tailwindcss&logoColor=22d3ee)
![Framer Motion](https://img.shields.io/badge/Motion-Framer%20Motion-18181b?style=flat-square)

</div>

---

## Fitur Utama

| Modul | Ringkasan |
|---|---|
| **Line Follower PID** | 5-channel sensor garis IR dengan kontrol PID halus (`Kp`, `Ki`, `Kd`, `Base PWM`) dan recovery saat keluar garis. |
| **Pemadam Api Otomatis** | Sensor api otomatis mengerem kedua motor N20 dan mengaktifkan kipas DC via N-Channel MOSFET dengan cooldown. |
| **Kokpit Web 3D (Next.js)** | Visualisasi **robot 3D interaktif (Three.js)**, **peta proyeksi perjalanan**, **radial speed gauge**, **backsound & SFX**, serta **Emergency Stop**. |
| **Tuning PID ke Flash** | Nilai PID bisa diubah langsung dari dashboard dan tersimpan permanen di memori **Flash NVS** ESP32-S3. |
| **100% Pin Luar SuperMini** | Seluruh kabel memakai pin luar **`GPIO 1` – `GPIO 13`** tanpa menyolder pad bagian dalam. |

---

## Mulai Cepat (Quick Start)

### 1. Jalankan Dashboard Utama — Mobil Elmo Cockpit (Next.js + 3D)
```bash
npm run web
```
Buka **`http://localhost:3001`** di browser. Bisa langsung dicoba dengan mode **Simulator** atau pindah ke **Wi-Fi** (`192.168.4.1` / IP kustom ESP32-S3).

### 2. Jalankan Dashboard Ringan / Simulator Vanilla JS
```bash
npm start
```
Buka **`http://127.0.0.1:3000`**.

### 3. Tes Motor via Kabel USB (Serial Monitor)
```bash
npm run usb
```

---

## Ringkasan Pinout ESP32-S3 SuperMini (`GPIO 1` – `13`)

| Kelompok | Komponen | Pin Modul | Pin ESP32-S3 SuperMini |
|---|---|---|---|
| **Sensor Garis** | 5-Channel IR (TCRT5000) | `S1` – `S5` | `GPIO 1, 2, 3, 4, 5` |
| **Sensor Api** | Flame Sensor | `DO` | `GPIO 6` |
| **Pemadam** | Modul MOSFET (Opto) + Kipas 4010 | `PWM` (Hijau) | `GPIO 7` (Biru: `+`, `LOAD`, `-`) |
| **Motor Kiri (A)** | TB6612FNG + N20 | `PWMA`, `AIN1`, `AIN2` | `GPIO 8, 9, 10` |
| **Motor Kanan (B)** | TB6612FNG + N20 | `BIN1`, `BIN2`, `PWMB` | `GPIO 11, 12, 13` |
| **Driver Enable** | TB6612FNG | `STBY` & `VCC` | `3V3` (jumper langsung) |
| **Daya** | Baterai LiPo 2S `7.4V` | `+7.4V` -> Saklar -> `VM` & `Buck 5V` -> `5V` | Semua `GND` disatukan (**Common Ground**) |

<details>
<summary><strong>Lihat Diagram Wiring Lengkap</strong></summary>
<br />
<img src="./docs/wiring-diagram.svg" alt="Wiring Diagram ESP32-S3 SuperMini" width="100%" />
</details>

---

## Struktur Proyek

```text
line-follower/
├── web-dashboard/                 # Kokpit Web Utama (Next.js, TypeScript, Tailwind, Framer Motion, Three.js)
├── dashboard/                     # Dashboard ringan Vanilla HTML/CSS/JS (tertanam di ESP32-S3)
├── firmware/
│   ├── line_follower_esp32s3/     # Firmware utama: Wi-Fi AP/WebServer + PID Flash NVS + USB Serial
│   ├── line_follower_auto/        # Firmware standalone: nyalakan saklar baterai -> langsung jalan
│   └── test_motor_tb6612/         # Sketch khusus tes arah & kecepatan 2x motor N20
├── docs/                          # Dokumentasi terklasifikasi & gambar wiring SVG
├── sim-server.js                  # Server simulator lokal untuk dashboard Vanilla JS
└── usb-monitor.js                 # Pembuka Serial Monitor USB (COM port)
```

---

## Dokumentasi Lengkap (Ramah Orang Awam)

Seluruh penjelasan sudah diklasifikasikan di folder `docs/`:

1. **[01 — Gambaran Umum](./docs/01-GAMBARAN-UMUM.md)** : Cara kerja Mobil Elmo dengan analogi sederhana & alur sistem.
2. **[02 — Hardware & Komponen](./docs/02-HARDWARE-DAN-KOMPONEN.md)** : Fungsi tiap komponen elektronik & peta pin SuperMini.
3. **[03 — Firmware & Panduan PID](./docs/03-FIRMWARE-DAN-PID.md)** : Pilihan 3 program ESP32-S3 & tabel solusi tuning PID.
4. **[04 — Panduan Dashboard Web](./docs/04-PANDUAN-DASHBOARD.md)** : Cara memakai Mobil Elmo Cockpit (3D, Peta, Musik, SFX, Wi-Fi).
5. **[Panduan Stick PlayStation (PS3/PS4/PS5)](./docs/stick.md)** : Peta tombol lengkap untuk mengendalikan Mobil Elmo pakai Stick PS.
6. **[Wiring Lengkap (Baterai + Saklar)](./docs/WIRING.md)** : Skema kabel lengkap mode mandiri ([gambar SVG](./docs/wiring-diagram.svg)).
7. **[Wiring Tes Motor (USB + 7.4V)](./docs/WIRING_TEST_MOTOR.md)** : Skema aman tes motor di meja ([gambar SVG](./docs/wiring-test-motor.svg)).

---

## Upload ke ESP32-S3 SuperMini (Arduino IDE)

1. Matikan saklar baterai (`OFF`), lalu hubungkan ESP32-S3 SuperMini ke laptop via USB-C.
2. Buka sketch sesuai kebutuhan:
   - **Dengan Dashboard Wi-Fi & PID Flash:** `firmware/line_follower_esp32s3/line_follower_esp32s3.ino`
   - **Langsung Jalan Pakai Saklar (Tanpa Wi-Fi):** `firmware/line_follower_auto/line_follower_auto.ino`
3. Pilih Board **`ESP32S3 Dev Module`** (aktifkan **`USB CDC On Boot: Enabled`**) dan Port COM, lalu klik **Upload**.
4. Cabut USB, nyalakan saklar baterai (`ON`). Untuk mode Wi-Fi, sambungkan ke **`LineFollower-S3`** (password: **`12345678`**) lalu buka `http://localhost:3001` atau `http://192.168.4.1`.
