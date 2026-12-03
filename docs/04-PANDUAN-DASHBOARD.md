# 04 — Panduan Dashboard Web "Mobil Elmo"

Proyek ini menyediakan **Dashboard Web Modern** untuk memantau perjalanan mobil secara langsung, mengendalikan arah mobil, menyalakan kipas, serta mengatur PID tanpa perlu membuka kode lagi.

---

## Dua Versi Dashboard di Proyek Ini

| Versi Dashboard | Lokasi Folder | Cara Menjalankan | Keunggulan |
|---|---|---|---|
| **Mobil Elmo Cockpit (Utama)** | `web-dashboard/` (Next.js + TypeScript + Tailwind + Framer Motion + Three.js) | `npm run web` -> buka `http://localhost:3001` | Tampilan kokpit otomotif gelap + aksen lime, **model robot 3D interaktif**, **peta proyeksi perjalanan**, **tuning PID ke Flash**, dan **backsound musik**. |
| **Dashboard Ringan (Offline ESP32)** | `dashboard/` (Vanilla HTML/CSS/JS) | `npm start` (`http://127.0.0.1:3000`) atau langsung di `http://192.168.4.1` saat konek Wi-Fi ESP32 | Sangat ringan (~35 KB), tertanam langsung di dalam chip ESP32-S3 sehingga bisa dibuka langsung dari HP tanpa laptop. |

---

## Mengenal Tiap Bagian di "Mobil Elmo Cockpit" (`http://localhost:3001`)

### 1. Navbar Atas (Sticky — Selalu Terlihat)
- **Logo & Status Koneksi:** Menampilkan nama **Mobil Elmo** dan titik indikator (**Lime** = terhubung, **Merah** = terputus) beserta latensi (`ms`).
- **Pilihan Sumber (`Simulator` / `Wi-Fi`):**
  - **`Simulator`:** Untuk mencoba seluruh dashboard di laptop meskipun robot belum dinyalakan.
  - **`Wi-Fi`:** Untuk terhubung langsung ke robot ESP32-S3 saat sedang berjalan.
- **Tombol `Musik`:** Menyalakan atau mematikan backsound ambient *night-drive* bawaan (bekerja 100% offline).
- **Tombol `Atur IP`:** Membuka jendela kecil (popover) untuk memasukkan alamat IP ESP32-S3 (default **`192.168.4.1`** untuk mode Wi-Fi bawaan ESP32, atau isi IP hotspot/router jika memakai jaringan bersama).
- **Mode Operasi (`Siaga` / `Auto` / `Manual`):**
  - **`Siaga`:** Mobil diam dan kipas mati.
  - **`Auto`:** Mobil otomatis mengikuti garis hitam dan memadamkan api jika terdeteksi.
  - **`Manual`:** Mobil dikendalikan penuh lewat tombol arah atau keyboard laptop.

### 2. Peta Proyeksi Perjalanan (Kolom Kiri)
- Menampilkan estimasi jarak tempuh (`m`), arah gerak saat ini (`Lurus`, `Belok Kiri`, `Belok Kanan`, `Berhenti`, `Api`), dan durasi jalan (`mm:ss`).
- **Warna Garis Jejak:**
  - **Lime:** Mobil melaju lurus dan stabil.
  - **Cyan (Biru Muda):** Mobil sedang melakukan koreksi belok tajam.
  - **Merah:** Mobil mengerem darurat atau mendeteksi api.
- **Overlay Lintasan (`Oval` / `Angka 8` / `Bebas`):** Membantu membandingkan jejak mobil dengan bentuk lintasan referensi, dilengkapi tombol Zoom (`+`/`-`) dan **`Reset`**.

### 3. Kartu Tuning PID (Kolom Tengah Atas)
- Mengatur **`Kp`**, **`Ki`**, **`Kd`**, dan **`Base PWM`** secara real-time.
- Klik **`Simpan PID`** untuk langsung menerapkan perubahan — pada mode Wi-Fi ESP32-S3, nilai ini otomatis tersimpan ke **Flash** agar tetap aktif saat baterai dimatikan dan dinyalakan lagi.

### 4. Kartu Sensor & Kipas (Kolom Tengah Bawah)
- **5 Kotak `S1`–`S5`:** Menyala warna lime sesuai sensor garis mana yang sedang menyentuh garis hitam, lengkap dengan angka **Error (`Err`)**.
- **Status Api:** Menampilkan badge **`Aman`** atau **`Terdeteksi`** (di mode Simulator tersedia tombol **`Uji Api`** untuk mencoba simulasi pemadaman).
- **Kontrol Kipas:** Tombol **`Nyalakan` / `Matikan`** dan slider **Daya (`25%–100%`)** untuk menguji kipas MOSFET.

### 5. Emergency Stop, Unit 3D & Gauge Kecepatan (Kolom Kanan)
- **Emergency Stop:** Saklar darurat untuk langsung mengerem kedua motor dan mematikan kipas seketika.
- **Unit 3D (Three.js):** Model 3D robot yang bisa diputar 360° dengan mouse/sentuhan. Roda N20 berputar sesuai kecepatan asli, 5 lampu sensor IR depan menyala saat membaca garis, dan baling-baling kipas di atas berputar saat kipas dinyalakan.
- **Kendali Manual:** Tahan tombol **`Kiri` / `Maju` / `Mundur` / `Kanan`** atau gunakan keyboard laptop (**`W A S D`** / **Tombol Panah**, **`Spasi`** untuk berhenti) + slider **`PWM`**.
- **Gauge Kecepatan:** Speedometer estimasi kecepatan (`cm/s` dan rata-rata `PWM`) diapit indikator **`Kiri`** dan **`Kanan`**.

---

## Cara Menghubungkan ke Mobil Fisik (Tanpa Kabel)

1. Pastikan firmware [line_follower_esp32s3.ino](../firmware/line_follower_esp32s3/line_follower_esp32s3.ino) sudah di-upload ke ESP32-S3 SuperMini.
2. Nyalakan saklar baterai 7.4V pada mobil.
3. Di laptop, sambungkan Wi-Fi ke **`LineFollower-S3`** (password: **`12345678`**).
4. Jalankan `npm run web` di terminal, lalu buka `http://localhost:3001`.
5. Klik **`Wi-Fi`** (atau klik **`Atur IP`** -> pastikan `192.168.4.1` -> klik **`Konek`**).
6. Mobil siap dipantau dan dikendalikan secara nirkabel!
