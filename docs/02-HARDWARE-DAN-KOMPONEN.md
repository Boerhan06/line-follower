# 02 — Penjelasan Hardware & Komponen Mobil Elmo

Dokumen ini mengelompokkan seluruh komponen fisik (hardware) pada Mobil Elmo ke dalam **5 kategori utama** agar mudah dipahami fungsi masing-masing bagiannya.

---

## Kategori 1: Otak Kendali (Mikrokontroler)

### ESP32-S3 SuperMini
- **Apa ini?** Komputer mini berukuran sangat kecil yang menjalankan seluruh program robot.
- **Kenapa dipakai?** Cepat (240 MHz), ukurannya ringkas untuk sasis mini, punya **Wi-Fi bawaan** untuk terhubung ke dashboard web, dan punya memori internal (**Flash NVS**) untuk menyimpan setelan PID agar tidak hilang saat baterai dimatikan.
- **Catatan Penting Pin:** Pada papan SuperMini, kita **hanya memakai 13 pin luar (`GPIO 1` sampai `GPIO 13`)** agar mudah disolder tanpa menyentuh pad kecil di bagian dalam papan.

---

## Kategori 2: Sistem Penggerak (Roda & Driver)

### 2x Motor DC Micro Metal Gear (N20)
- **Apa ini?** Dua buah motor DC berukuran kecil tetapi bertenaga besar karena dilengkapi kotak roda gigi (*gearbox*) logam.
- **Cara kerja belok:** Mobil ini tidak memakai setir depan, melainkan sistem *differential drive* (seperti tank):
  - Kedua roda maju sama cepat -> **Lurus**.
  - Roda kiri lebih cepat dari roda kanan -> **Belok Kanan**.
  - Roda kanan lebih cepat dari roda kiri -> **Belok Kiri**.

### Motor Driver TB6612FNG (Dual Channel)
- **Apa ini?** "Penerjemah tenaga" antara otak ESP32-S3 dan 2 motor N20.
- **Kenapa wajib dipakai?** Pin ESP32-S3 hanya mengeluarkan arus listrik sangat kecil (tidak kuat memutar motor dan bisa rusak jika disambung langsung). TB6612FNG mengambil sinyal perintah kecil dari ESP32-S3 lalu menyalurkan tenaga besar dari baterai 7.4V ke motor.
- **Keunggulan dibanding L298N:** Ukurannya jauh lebih kecil, lebih hemat baterai, tidak cepat panas, dan mendukung fitur rem cepat (*short brake*).
- **Pin yang dipakai:** `GPIO 8`–`13`, sedangkan pin `STBY` langsung disambung ke `3V3` agar selalu siap aktif.

---

## Kategori 3: Indra Robot (Sensor)

### 5-Channel Sensor Garis IR (Inframerah)
- **Apa ini?** Barisan 5 lampu inframerah kecil (`S1` kiri jauh sampai `S5` kanan jauh) yang dipasang menghadap ke lantai di bagian depan mobil.
- **Cara kerja:** Lantai putih memantulkan cahaya inframerah, sedangkan garis hitam menyerap cahaya. Dari 5 sensor ini, ESP32-S3 tahu persis seberapa jauh mobil melenceng dari tengah garis.
- **Pin yang dipakai:** `GPIO 1, 2, 3, 4, 5` (suplai `3V3`).

### Sensor Api (Flame Sensor)
- **Apa ini?** Sensor cahaya khusus yang peka terhadap spektrum inframerah dari nyala api.
- **Cara kerja:** Saat ada api di depan mobil, output `DO` berubah menjadi sinyal aktif (`LOW`), lalu ESP32-S3 langsung mengerem motor dan menyalakan kipas.
- **Pin yang dipakai:** `GPIO 6` (suplai `3V3`).

---

## Kategori 4: Sistem Pemadam Api

### Kipas DC + N-Channel MOSFET (Logic-Level)
- **Apa fungsi MOSFET?** Sama seperti motor, kipas DC butuh arus besar sehingga tidak boleh dicolok langsung ke pin ESP32-S3. **MOSFET** (misal `IRLZ44N` atau `AO3400`) berperan sebagai saklar elektronik super cepat yang dikendalikan oleh `GPIO 7`.
- **Komponen pengaman wajib di sekitar MOSFET:**
  1. **Resistor `220 Ω`** (antara `GPIO 7` dan kaki *Gate* MOSFET): melindungi pin ESP32-S3 dari lonjakan arus awal.
  2. **Resistor `10k Ω`** (antara kaki *Gate* dan `GND`): memastikan kipas **tetap mati** saat mobil baru dinyalakan.
  3. **Diode Flyback (`1N5819` / `1N4007`)** dipasang paralel di kabel kipas: menyerap lonjakan tegangan balik (*back-EMF*) saat kipas dimatikan agar MOSFET tidak rusak.

---

## Kategori 5: Sumber Daya (Listrik & Keamanan)

### Baterai LiPo 2S (7.4V) + Saklar Utama + Step-Down Buck Converter 5V
- **Kenapa pakai 2 jalur tegangan?**
  - **Jalur Tenaga (`7.4V`):** Langsung dari baterai (lewat saklar) menuju `VM` TB6612FNG dan kipas DC.
  - **Jalur Otak (`5.0V` -> `3.3V`):** Tegangan `7.4V` diturunkan dulu oleh **Buck Converter** menjadi tepat **`5.0V`** sebelum masuk ke pin `5V` ESP32-S3 SuperMini.
- **Aturan Emas Kelistrikan:**
  1. Jangan pernah hubungkan `+7.4V` baterai langsung ke pin `5V` atau `3V3` ESP32-S3 (papan akan langsung terbakar).
  2. **Common Ground (`GND`):** Semua kabel negatif (`GND`) dari baterai, buck converter, ESP32-S3, TB6612FNG, sensor, dan MOSFET **wajib disatukan** agar sinyal bisa terbaca.

---

## Ringkasan Peta Pin ESP32-S3 SuperMini

| Pin Luar SuperMini | Terhubung ke | Kelompok |
|---|---|---|
| `GPIO 1` – `GPIO 5` | Sensor Garis IR (`S1` – `S5`) | Sensor Garis |
| `GPIO 6` | Sensor Api (`DO`) | Sensor Api |
| `GPIO 7` | Gate MOSFET Kipas | Pemadam |
| `GPIO 8`, `9`, `10` | TB6612FNG (`PWMA`, `AIN1`, `AIN2`) | Motor Kiri (N20 A) |
| `GPIO 11`, `12`, `13` | TB6612FNG (`BIN1`, `BIN2`, `PWMB`) | Motor Kanan (N20 B) |
| `3V3` | `VCC` Sensor IR, `VCC` Sensor Api, `VCC` + `STBY` TB6612FNG | Daya Logika |
| `5V` | Output `5.0V` dari Buck Converter | Daya Otak |
| `GND` | Semua `GND` modul & negatif baterai | Ground Bersama |

Untuk gambar kabel lengkapnya, lihat [WIRING.md](./WIRING.md) dan [wiring-diagram.svg](./wiring-diagram.svg).
