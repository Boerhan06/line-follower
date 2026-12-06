# Robot Line Follower ESP32 (Kode Referensi)

Robot **Line Follower** otomatis berbasis **ESP32**, **5 sensor garis IR (TCRT5000)**, dan **driver motor TB6612FNG**. Robot ini memakai algoritma **PID** agar mampu mengikuti garis hitam di lantai secara halus, kencang di jalur lurus, serta sigap di tikungan tajam.

---

## Ringkasan Proyek

Secara sederhana, cara kerja robot ini bisa dibayangkan seperti pengemudi mobil:
1. **5 Sensor Garis (`S1` - `S5`)** berperan sebagai "mata" di bagian depan untuk membaca posisi garis hitam.
2. **ESP32** berperan sebagai "otak" yang menghitung seberapa melenceng posisi robot dari tengah garis menggunakan rumus **PID (`Kp`, `Ki`, `Kd`)**.
3. **Driver Motor TB6612FNG** mengatur kecepatan roda kiri dan kanan secara otomatis agar robot terus kembali ke tengah garis.

---

## Fitur Utama

- **Otak ESP32:** Cepat memproses pembacaan 5 sensor setiap 5 milidetik (200 Hz).
- **Algoritma PID Diskrit:** Koreksi belok halus (`Kp = 22.0`, `Ki = 0.0`, `Kd = 12.0`).
- **5 Channel Sensor IR TCRT5000:** Pembacaan posisi garis lebih presisi dibanding sensor 2 atau 3 channel.
- **Kecepatan Adaptif:** Otomatis ngebut (`FAST_SPEED = 255`) saat lurus di tengah (`S3`), dan melambat (`BASE_SPEED = 200`) saat mulai berbelok.
- **Pencarian Garis Hilang:** Menyimpan arah sisi terakhir garis (`lastDir`) agar langsung berputar di tempat jika garis sempat lepas di tikungan tajam.

---

## Daftar Komponen

| Komponen | Fungsi |
|---|---|
| **ESP32 Development Board** | Mikrokontroler utama pengendali sensor dan motor |
| **Driver Motor TB6612FNG** | Pengatur arah dan kecepatan (PWM) 2 motor DC |
| **5x Sensor IR TCRT5000** | Mendeteksi perbedaan garis hitam dan lantai putih |
| **2x Motor DC Gearbox (N30)** | Penggerak roda kiri dan kanan |
| **Baterai Lithium** | Sumber daya utama robot |
| **Buck Converter LM2596** | Penurun tegangan baterai agar stabil untuk sistem |
| **Sasis & Roda** | Kerangka utama penopang komponen |

---

## Peta Pin (Sesuai Kode Referensi)

| Bagian | Pin Modul | Pin ESP32 | Keterangan |
|---|---|---|---|
| **Sensor Garis** | `S1, S2, S3, S4, S5` | `GPIO 34, 35, 32, 33, 25` | Input analog (ADC 10-bit, threshold `700`) |
| **Motor Kanan (A)** | `AIN1, AIN2, PWMA` | `GPIO 12, 13, 14` | Penggerak roda kanan |
| **Motor Kiri (B)** | `BIN1, BIN2, PWMB` | `GPIO 27, 26, 15` | Penggerak roda kiri |
| **Driver Enable** | `STBY` | `GPIO 4` | Diatur `HIGH` agar driver motor aktif |

---

## Cara Kerja Logika Kode (`Line-Following-Robot.ino`)

1. **Membaca Sensor:** Kelima sensor dibaca secara analog (`0 - 1023`). Nilai di bawah `THRESHOLD` (`700`) dianggap mendeteksi **garis hitam (`1`)**, selebihnya **lantai putih (`0`)**.
2. **Mengingat Arah Terakhir:** Jika sensor kiri (`S1`/`S2`) kena garis, arah disimpan ke **kiri (`-1`)**; jika sensor kanan (`S4`/`S5`) kena garis, arah disimpan ke **kanan (`+1`)**.
3. **Menghitung Error Garis:** Tiap sensor diberi bobot **`-4, -2, 0, +2, +4`** lalu dijumlahkan:
   - Error `0` = posisi tepat di tengah (`S3`).
   - Error negatif (`-2`, `-4`, `-6`) = garis ada di kiri, robot belok kiri.
   - Error positif (`+2`, `+4`, `+6`) = garis ada di kanan, robot belok kanan.
4. **Jika Garis Hilang (`active == 0`):** Robot langsung berputar di tempat (`TURN_SPEED = 210`) ke arah sisi terakhir garis terlihat sampai garis ditemukan lagi.
5. **Koreksi PID ke Motor:**
   - `koreksi = (Kp * error) + (Ki * integral) + (Kd * (error - prevError))`
   - Motor Kiri = `kecepatan + koreksi`, Motor Kanan = `kecepatan - koreksi`.

---

## Struktur Folder

```text
refrennnsi-kode/
├── Code/
│   └── Line-Following-Robot.ino   # Kode utama ESP32 (Arduino IDE)
├── Circuit/
│   └── Circuit-Diagram.png        # Gambar skema rangkaian kabel
├── Images/
│   └── Robot.jpeg                 # Foto fisik robot referensi
├── Videos/
│   └── Demo.MOV                   # Video demo robot berjalan di lintasan
├── Report/
│   └── Project_Report.pdf         # Laporan lengkap proyek
└── README.md                      # Panduan ini
```

---

## Ide Pengembangan Lanjutan

- Monitoring status robot secara nirkabel (Wi-Fi / WebSocket).
- Kendali jarak jauh via Wi-Fi atau Bluetooth.
- Pengaturan nilai PID dan threshold langsung dari dashboard tanpa upload ulang.
- Penambahan sensor rintangan / pemadam api.

---

## Kredit Pembuat Asli

- **Nama:** Muhammad Ali Haider (Mechatronics Engineering Student)
- **LinkedIn:** [hafiz-muhammad-ali-h-38416b282](https://www.linkedin.com/in/hafiz-muhammad-ali-h-38416b282)
- **GitHub:** [hafizalihaider](https://github.com/hafizalihaider)
