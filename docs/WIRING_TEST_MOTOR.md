# Wiring Tes Motor: ESP32-S3 SuperMini (USB Laptop) + TB6612FNG (Baterai 7.4V)

Panduan ini khusus untuk **ESP32-S3 SuperMini** (**100% pin luar, maksimal GPIO 13**, tidak perlu solder pad bagian dalam) dengan konfigurasi *dual-power*:
- **ESP32-S3 SuperMini** mendapat daya dari **USB Laptop** (sekaligus upload & kontrol via kabel USB).
- **2x Motor N20 + TB6612FNG** mendapat daya dari **Baterai LiPo 2S 7.4V**.
- Pin **`STBY`** TB6612FNG langsung di-jumper ke **`3V3` / `VCC`** agar hemat 1 GPIO.

---

## Diagram Rangkaian Tes Motor

![Wiring Tes Motor ESP32-S3 SuperMini](./wiring-test-motor.svg)

---

## Tabel Koneksi Pin (100% Pin Luar SuperMini)

| Dari | Pin | Ke | Pin | Catatan |
|---|---|---|---|---|
| **Laptop** | Port USB | **ESP32-S3 SuperMini** | Port USB-C | Suplai 5V untuk SuperMini + kontrol Serial |
| **ESP32-S3 SuperMini** | `3V3` | **TB6612FNG** | `VCC` **dan** `STBY` | Jumper `STBY` ke `VCC` (3.3V) |
| **ESP32-S3 SuperMini** | `GPIO 8` | **TB6612FNG** | `PWMA` | PWM Motor Kiri (20 kHz) |
| **ESP32-S3 SuperMini** | `GPIO 9` | **TB6612FNG** | `AIN1` | Arah Motor Kiri |
| **ESP32-S3 SuperMini** | `GPIO 10` | **TB6612FNG** | `AIN2` | Arah Motor Kiri |
| **ESP32-S3 SuperMini** | `GPIO 11` | **TB6612FNG** | `BIN1` | Arah Motor Kanan |
| **ESP32-S3 SuperMini** | `GPIO 12` | **TB6612FNG** | `BIN2` | Arah Motor Kanan |
| **ESP32-S3 SuperMini** | `GPIO 13` | **TB6612FNG** | `PWMB` | PWM Motor Kanan (20 kHz) |
| **Baterai 7.4V** | **Positif (+)** | **TB6612FNG** | `VM` | **HANYA ke `VM`**, jangan ke `5V`/`3V3` SuperMini |
| **Baterai 7.4V** | **Negatif (-)** | **TB6612FNG** + **SuperMini** | `GND` | **WAJIB Common Ground** (ketiga GND disatukan) |
| **TB6612FNG** | `AO1`, `AO2` | **Motor N20 Kiri** | `M+`, `M-` | Channel A |
| **TB6612FNG** | `BO1`, `BO2` | **Motor N20 Kanan** | `M+`, `M-` | Channel B |

---

## Cara Kontrol Motor via Kabel USB (`COM8`, 115200 baud)

Sketch: [test_motor_tb6612.ino](../firmware/test_motor_tb6612/test_motor_tb6612.ino)

Jalankan di terminal:

```bash
npm run usb
```

Atau buka Serial Monitor Arduino IDE (`COM8`, `115200 baud`), lalu ketik:
- `1` / `2` : Motor Kiri Maju / Mundur
- `3` / `4` : Motor Kanan Maju / Mundur
- `w` / `s` : Kedua Motor Maju / Mundur
- `a` / `d` : Putar Kiri / Kanan
- `x` : STOP / Rem
- `t` : Urutan Tes Otomatis (1.5 detik tiap langkah)
- `+` / `-` : Tambah / kurangi PWM kecepatan (default `120`)
