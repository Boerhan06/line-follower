# Panduan & Wiring Tes Motor (ESP32-S3 USB Laptop + Motor Baterai 7.4V)

Panduan ini khusus untuk **pengujian motor N20 + TB6612FNG di meja kerja**, di mana **ESP32-S3 mendapat daya dari USB Laptop** dan **motor mendapat daya dari baterai 7.4V**.

Pinout yang digunakan **sama persis** dengan firmware utama, jadi setelah tes berhasil kamu tidak perlu melepas atau mengubah kabel motor lagi.

---

## Gambar Rangkaian Tes Motor

![Wiring Tes Motor ESP32-S3 USB + Baterai 7.4V](./wiring-test-motor.svg)

---

## Tabel Koneksi Kabel

### 1. Sumber Daya (Dual-Power)

| Sumber Daya | Terhubung ke | Catatan Penting |
|---|---|---|
| **USB-C Laptop** | Port **USB-C ESP32-S3** | Menyuplai ESP32-S3 sekaligus untuk upload & Serial Monitor |
| **Baterai 7.4V (+)** | `VM` pada **TB6612FNG** | **HANYA ke `VM`!** Jangan dihubungkan ke `5V` atau `3V3` ESP32-S3 |
| **Baterai 7.4V (-)** | `GND` **TB6612FNG** + `GND` **ESP32-S3** | **WAJIB disatukan (Common Ground)** agar sinyal PWM terbaca |
| **ESP32-S3 `3V3`** | `VCC` pada **TB6612FNG** | Daya logika 3.3V untuk chip TB6612FNG |

### 2. Sinyal Kontrol ESP32-S3 ke TB6612FNG

| GPIO ESP32-S3 | Pin TB6612FNG | Fungsi |
|---|---|---|
| `GPIO 11` | `PWMA` | Kecepatan Motor Kiri |
| `GPIO 12` | `AIN1` | Arah 1 Motor Kiri |
| `GPIO 13` | `AIN2` | Arah 2 Motor Kiri |
| `GPIO 14` | `STBY` | Enable Driver (`HIGH`) |
| `GPIO 15` | `BIN1` | Arah 1 Motor Kanan |
| `GPIO 16` | `BIN2` | Arah 2 Motor Kanan |
| `GPIO 17` | `PWMB` | Kecepatan Motor Kanan |
| `GND` | `GND` | Ground Bersama (dengan `(-)` Baterai 7.4V) |

### 3. TB6612FNG ke 2x Motor N20

| Pin TB6612FNG | Motor |
|---|---|
| `AO1`, `AO2` | 2 kabel **Motor N20 Kiri** |
| `BO1`, `BO2` | 2 kabel **Motor N20 Kanan** |

---

## Urutan Tes yang Aman

1. **Jangan pasang baterai 7.4V dulu.** Hubungkan semua kabel sinyal (`GPIO 11..17`), `3V3 -> VCC`, dan `GND -> GND`.
2. Colok **USB-C ESP32-S3 ke laptop**.
3. Buka [test_motor_tb6612.ino](../firmware/test_motor_tb6612/test_motor_tb6612.ino) di **Arduino IDE**, pilih board **ESP32S3 Dev Module**, lalu **Upload**.
4. Buka **Serial Monitor** di **115200 baud** (pastikan menu perintah muncul; kondisi awal otomatis **STOP**).
5. **Angkat roda robot** (ganjal chasis agar roda melayang dan tidak meluncur dari meja).
6. Baru sambungkan **Baterai 7.4V** (`+` ke `VM` TB6612FNG, `-` ke `GND` bersama).
7. Kirim huruf perintah di Serial Monitor:
   - `1` = Motor Kiri maju, `2` = Motor Kiri mundur
   - `3` = Motor Kanan maju, `4` = Motor Kanan mundur
   - `w` = Keduanya maju, `s` = Keduanya mundur, `a` = Putar kiri, `d` = Putar kanan
   - `t` = Urutan tes otomatis (masing-masing 1.5 detik)
   - `+` / `-` = Naikkan atau turunkan PWM
   - `x` = **STOP / REM**

> **Jika salah satu roda berputar terbalik** saat diberi perintah `1` atau `3`, cukup tukar kabel `AO1`/`AO2` (motor kiri) atau `BO1`/`BO2` (motor kanan), atau ubah `INVERT_MOTOR_LEFT` / `INVERT_MOTOR_RIGHT` di `config.h` pada firmware utama.
