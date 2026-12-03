# Wiring Standalone: ESP32-S3 SuperMini Line Follower (Langsung Jalan Pakai Saklar Baterai)

Panduan wiring ini dibuat khusus agar robot **langsung berjalan otomatis begitu saklar baterai 7.4V dinyalakan (ON)** tanpa perlu terhubung ke laptop/Wi-Fi.

- **Board:** ESP32-S3 SuperMini (**100% pin luar: `GPIO 1` s/d `GPIO 13`**, nol pin dalam)
- **Sensor Garis:** 5-Channel IR (TCRT5000 / BFD-1000)
- **Motor:** 2x Motor N20 + Driver **TB6612FNG**
- **Opsional Pemadam Api:** Sensor Api + Kipas DC via N-Channel MOSFET
- **Firmware siap upload:** [line_follower_auto.ino](../firmware/line_follower_auto/line_follower_auto.ino)

---

## Diagram Wiring Lengkap

![Wiring Diagram ESP32-S3 SuperMini](./wiring-diagram.svg)

---

## 1. Jalur Daya dari Baterai 7.4V + Saklar Utama

Dengan rangkaian ini, **1 saklar utama** langsung menghidupkan ESP32-S3 SuperMini, driver motor TB6612FNG, 5 sensor garis, sensor api, dan kipas sekaligus.

```mermaid
flowchart LR
  BAT["Baterai LiPo 2S 7.4V (+)"] --> SW["Saklar Utama ON/OFF"]
  SW -->|"+7.4V"| BUCK["Step-Down Buck 5V 3A (IN+)"]
  SW -->|"+7.4V"| VM["TB6612FNG (VM)"]
  SW -->|"+7.4V"| FAN["Kipas DC (+)"]
  BUCK -->|"+5.0V (Wajib cek multimeter)"| ESP5V["ESP32-S3 SuperMini (5V)"]
  ESP5V -->|"Regulator Internal -> 3V3"| RAIL33["Jalur 3.3V"]
  RAIL33 --> TBVCC["TB6612FNG (VCC + STBY)"]
  RAIL33 --> IRVCC["5 Sensor Garis IR (VCC)"]
  RAIL33 --> FLAMEVCC["Sensor Api (VCC)"]
```

### Aturan Jalur Daya & Ground
1. **Setel Buck Converter ke tepat `5.0V`** memakai multimeter *sebelum* menyambungkan `OUT+` ke pin **`5V`** ESP32-S3 SuperMini.
2. **Jangan pernah** sambungkan `+7.4V` baterai langsung ke pin `5V` atau `3V3` ESP32-S3 SuperMini.
3. **Common Ground (WAJIB):** Satukan semua kabel hitam/negatif (**`GND`**) dari Baterai `(-)`, Buck `IN-/OUT-`, ESP32-S3 `GND`, TB6612FNG `GND`, Sensor IR `GND`, Sensor Api `GND`, dan MOSFET `Source`.
4. **Saat Upload via USB Laptop:** Pastikan **Saklar Baterai posisi OFF** dulu agar daya USB dan daya Buck 5V tidak bentrok. Setelah selesai upload, cabut kabel USB, taruh robot di garis, lalu **nyalakan Saklar Baterai (ON)** — robot tunggu 2 detik lalu langsung jalan!

---

## 2. Tabel Wiring Lengkap (100% Pin Luar ESP32-S3 SuperMini)

### A. 5 Sensor Garis IR (`GPIO 1` – `GPIO 5`)

| Pin Modul Sensor IR | Sambung ke ESP32-S3 SuperMini | Posisi |
|---|---|---|
| `VCC` | `3V3` | Suplai 3.3V |
| `GND` | `GND` Bersama | Ground |
| `S1` / `OUT1` | **`GPIO 1`** | Paling Kiri (`-2`) |
| `S2` / `OUT2` | **`GPIO 2`** | Kiri (`-1`) |
| `S3` / `OUT3` | **`GPIO 3`** | Tengah (`0`) |
| `S4` / `OUT4` | **`GPIO 4`** | Kanan (`+1`) |
| `S5` / `OUT5` | **`GPIO 5`** | Paling Kanan (`+2`) |

### B. Motor Driver TB6612FNG + 2x Motor N20 (`GPIO 8` – `GPIO 13`)

| Pin TB6612FNG | Sambung ke | Keterangan |
|---|---|---|
| `VM` | `+7.4V` (setelah Saklar) | Daya motor N20 |
| `VCC` | `3V3` SuperMini | Logika 3.3V |
| `STBY` | **`3V3`** (jumper ke `VCC`) | Wajib HIGH agar driver aktif (hemat 1 GPIO) |
| `GND` | `GND` Bersama | Ground |
| `PWMA` | **`GPIO 8`** | PWM Motor Kiri |
| `AIN1` | **`GPIO 9`** | Arah 1 Motor Kiri |
| `AIN2` | **`GPIO 10`** | Arah 2 Motor Kiri |
| `BIN1` | **`GPIO 11`** | Arah 1 Motor Kanan |
| `BIN2` | **`GPIO 12`** | Arah 2 Motor Kanan |
| `PWMB` | **`GPIO 13`** | PWM Motor Kanan |
| `AO1`, `AO2` | **Motor N20 Kiri** | Tukar kabel jika arah putaran terbalik |
| `BO1`, `BO2` | **Motor N20 Kanan** | Tukar kabel jika arah putaran terbalik |

### C. Sensor Api & Kipas MOSFET (`GPIO 6` – `GPIO 7`, Langsung 7.4V Tanpa Step-Up)

> Jika kamu **belum memasang** sensor api dan kipas, firmware [line_follower_auto.ino](../firmware/line_follower_auto/line_follower_auto.ino) **tetap aman langsung jalan** sebagai line follower (karena `GPIO 6` menggunakan `INPUT_PULLUP` sehingga tidak memicu deteksi api palsu).

![Detail Wiring MOSFET dan Kipas 4010](./wiring-mosfet-kipas.svg)

| Komponen | Pin | Sambung ke | Keterangan |
|---|---|---|---|
| **Sensor Api** | `VCC` / `GND` | `3V3` / `GND` Bersama | Wajib 3.3V |
| **Sensor Api** | `DO` | **`GPIO 6`** | Aktif `LOW` saat ada api |
| **MOSFET Kipas** | **Kaki Kiri — Gate (`G`)** | **`GPIO 7`** via Resistor `220 Ω` | Plus Resistor pulldown `10k Ω` dari `Gate` ke `GND` |
| **MOSFET Kipas** | **Kaki Tengah — Drain (`D`)** | Kabel **Hitam `(-)`** Kipas 4010 | Low-side switch (memutus jalur negatif kipas) |
| **MOSFET Kipas** | **Kaki Kanan — Source (`S`)** | `GND` Bersama & `(-)` Baterai | Jalur negatif |
| **Kipas 4010** | Kabel **Merah `(+)`** | **`+7.4V` Baterai** (setelah Saklar, tanpa step-up) | Pasang **Dioda** (`1N4007`/`1N5819`) paralel kipas: **garis putih/katoda** ke kabel **Merah `(+)`**, sisi hitam ke kabel **Hitam `(-)`/Drain** |

---

## 3. Cara Upload & Jalankan

1. Matikan saklar baterai (`OFF`), lalu colok **ESP32-S3 SuperMini** ke laptop via USB-C.
2. Buka [line_follower_auto.ino](../firmware/line_follower_auto/line_follower_auto.ino) di **Arduino IDE**.
3. Pilih Board: **ESP32S3 Dev Module** dan Port COM yang muncul, lalu klik **Upload**.
4. Cabut kabel USB-C dari ESP32-S3 SuperMini.
5. Letakkan robot di atas lintasan garis hitam, lalu **nyalakan Saklar Baterai (`ON`)**.
6. Robot akan diam **2 detik** lalu langsung melaju mengikuti garis!

### Troubleshooting Cepat
- **Salah satu motor mundur saat harusnya maju:** Tukar kabel `AO1/AO2` (kiri) atau `BO1/BO2` (kanan), atau ubah `INVERT_MOTOR_LEFT` / `INVERT_MOTOR_RIGHT` jadi `true` di bagian atas `line_follower_auto.ino`.
- **Robot malah menjauhi garis / belok terbalik:** Ubah `#define LINE_ACTIVE_LOW false` jika modul IR kamu aktif `HIGH` di garis hitam, atau pastikan urutan sensor `S1` (kiri) ke `S5` (kanan) tidak terbalik.
- **Robot terlalu goyang / oleng:** Naikkan `KD` sedikit (misal `22.0f` -> `28.0f`) atau turunkan `BASE_SPEED` (misal `115`).
