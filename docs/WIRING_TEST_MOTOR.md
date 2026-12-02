# Panduan Tes Motor: ESP32-S3 (USB Laptop) + 2x Motor N20 (Baterai 7.4V)

Panduan ini khusus untuk **mengetes motor N20 & driver TB6612FNG** di meja kerja, di mana **ESP32-S3 disuplai dari USB Laptop** dan **motor disuplai dari baterai LiPo 2S 7.4V**.

## Diagram Rangkaian Tes Motor

![Rangkaian Tes Motor USB Laptop + Baterai 7.4V](./wiring-test-motor.svg)

---

## Tabel Koneksi (Khusus Tes Motor)

| Dari | Ke | Catatan Penting |
|---|---|---|
| **Laptop (USB-C)** | **Port USB-C ESP32-S3** | Menyuplai daya ESP32-S3 sekaligus komunikasi Serial Monitor |
| **Baterai 7.4V (`+`)** | **TB6612FNG `VM`** | **HANYA** ke `VM` TB6612FNG (jangan sentuh pin `5V`/`3V3` ESP32-S3) |
| **Baterai 7.4V (`-`)** | **TB6612FNG `GND` + ESP32-S3 `GND`** | **WAJIB Common Ground** agar sinyal PWM dari ESP32-S3 terbaca oleh TB6612FNG |
| **ESP32-S3 `3V3`** | **TB6612FNG `VCC`** | Tegangan logika driver motor (3.3V) |
| **ESP32-S3 `GPIO 11`** | **TB6612FNG `PWMA`** | Kecepatan Motor Kiri (A) |
| **ESP32-S3 `GPIO 12`** | **TB6612FNG `AIN1`** | Arah 1 Motor Kiri |
| **ESP32-S3 `GPIO 13`** | **TB6612FNG `AIN2`** | Arah 2 Motor Kiri |
| **ESP32-S3 `GPIO 14`** | **TB6612FNG `STBY`** | Enable driver (`HIGH`) |
| **ESP32-S3 `GPIO 15`** | **TB6612FNG `BIN1`** | Arah 1 Motor Kanan |
| **ESP32-S3 `GPIO 16`** | **TB6612FNG `BIN2`** | Arah 2 Motor Kanan |
| **ESP32-S3 `GPIO 17`** | **TB6612FNG `PWMB`** | Kecepatan Motor Kanan (B) |
| **TB6612FNG `AO1`, `AO2`** | **Motor N20 Kiri** | Tukar 2 kabel ini jika arah putaran terbalik |
| **TB6612FNG `BO1`, `BO2`** | **Motor N20 Kanan** | Tukar 2 kabel ini jika arah putaran terbalik |

---

## Cara Menjalankan Tes Motor

1. Pastikan semua kabel terpasang sesuai diagram di atas, dan **ganjal sasis** agar roda tidak menyentuh meja.
2. Buka sketch [test_motor_tb6612.ino](../firmware/test_motor_tb6612/test_motor_tb6612.ino) di **Arduino IDE**.
3. Pilih Board **ESP32S3 Dev Module** & COM Port, lalu klik **Upload**.
4. Buka **Serial Monitor** di Arduino IDE pada baudrate **`115200`**.
5. Nyalakan/sambungkan baterai **7.4V** ke `VM` TB6612FNG.
6. Ketik salah satu perintah di Serial Monitor lalu tekan **Enter**:
   - `t` : Jalankan tes otomatis (Motor Kiri -> Motor Kanan -> Maju -> Mundur -> Stop)
   - `1` : Tes Motor Kiri saja (1.5 detik)
   - `2` : Tes Motor Kanan saja (1.5 detik)
   - `w` / `s` / `a` / `d` : Maju / Mundur / Kiri / Kanan
   - `x` : Stop / Rem

## Checklist Keamanan USB Laptop
- **Jangan pernah** menghubungkan `+7.4V` baterai ke pin `5V`, `VIN`, atau `3V3` pada ESP32-S3 saat tersambung ke laptop.
- **Jangan lupa menyatukan `GND`**: jika lupa menyambungkan `GND` baterai ke `GND` ESP32-S3, motor tidak akan mau berputar meskipun program sudah jalan.
- Saat selesai mengetes, cabut baterai `7.4V` terlebih dahulu sebelum melepas kabel jumper.
