# 01 — Gambaran Umum Proyek "Mobil Elmo"

Dokumen ini menjelaskan **apa itu Mobil Elmo** dan **bagaimana cara kerjanya** dengan bahasa sederhana agar mudah dipahami siapa saja, termasuk yang baru pertama kali mengenal robotika.

---

## Apa Itu Mobil Elmo?

**Mobil Elmo** adalah robot mobil pintar mini yang mampu:
1. **Mengikuti jalur garis hitam secara otomatis** (*Line Follower*), seperti mobil otonom di atas lintasan.
2. **Mendeteksi dan memadamkan api secara otomatis** menggunakan sensor api dan kipas kecil di atas mobil.
3. **Dipantau dan dikendalikan secara langsung dari layar komputer/HP** melalui dashboard web modern (**Mobil Elmo Cockpit**) yang menampilkan mobil dalam bentuk **3D**, **peta proyeksi perjalanan**, dan pengaturan kecepatan/keseimbangan (**PID**).

---

## Analogi Tubuh Manusia (Cara Kerja Sederhana)

Agar mudah dibayangkan, setiap bagian pada Mobil Elmo bekerja seperti tubuh manusia:

| Bagian Tubuh | Komponen di Mobil Elmo | Tugas Utama |
|---|---|---|
| **Otak** | **ESP32-S3 SuperMini** | Membaca sensor, menghitung arah belok, mengirim sinyal ke motor & kipas, serta memancarkan Wi-Fi ke dashboard. |
| **Mata (Jalan)** | **5 Sensor Garis IR** | Melihat posisi garis hitam di bawah mobil (apakah garis ada di kiri, tengah, atau kanan). |
| **Mata (Bahaya)** | **Sensor Api (Flame)** | Mendeteksi adanya nyala api di depan mobil. |
| **Otot & Kaki** | **Driver TB6612FNG + 2 Motor N20** | Memutar roda kiri dan kanan agar mobil bisa maju, mundur, dan berbelok halus. |
| **Pemadam** | **MOSFET + Kipas DC** | Saklar elektronik yang menyalakan kipas dengan kencang untuk meniup dan memadamkan api. |
| **Jantung / Energi** | **Baterai LiPo 2S 7.4V + Buck 5V + Saklar** | Sumber listrik utama untuk seluruh sistem agar mobil bisa berjalan tanpa kabel. |
| **Layar Kokpit** | **Dashboard Web (Next.js + Three.js)** | Menampilkan kondisi mobil secara langsung (3D, peta lintasan, kecepatan, dan tombol kontrol). |

---

## Alur Kerja Mobil Saat Berjalan

```mermaid
flowchart TD
  A["Saklar Baterai ON"] --> B["5 Sensor IR membaca posisi garis"]
  B --> C{"Ada api di depan?"}
  C -- "Ya" --> D["Rem kedua motor N20"]
  D --> E["Nyalakan Kipas via MOSFET"]
  E --> F["Tunggu api padam + pendinginan 1.5 detik"]
  F --> B
  C -- "Tidak" --> G["Otak ESP32-S3 menghitung koreksi PID"]
  G --> H["TB6612FNG mengatur kecepatan Roda Kiri & Kanan"]
  H --> I["Data dikirim ke Dashboard Web Mobil Elmo"]
  I --> B
```

---

## Peta Dokumentasi Proyek

Baca dokumen secara berurutan sesuai kebutuhan kamu:

1. **[01-GAMBARAN-UMUM.md](./01-GAMBARAN-UMUM.md)** — Pengenalan konsep dan cara kerja (dokumen ini).
2. **[02-HARDWARE-DAN-KOMPONEN.md](./02-HARDWARE-DAN-KOMPONEN.md)** — Penjelasan detail tiap komponen elektronik, fungsi, dan alasan pemilihannya.
3. **[03-FIRMWARE-DAN-PID.md](./03-FIRMWARE-DAN-PID.md)** — Pilihan program ESP32-S3 dan cara menyetel PID dengan bahasa awam.
4. **[04-PANDUAN-DASHBOARD.md](./04-PANDUAN-DASHBOARD.md)** — Cara menjalankan dan memakai Dashboard Web Mobil Elmo (3D, peta perjalanan, musik, dan kontrol).
5. **[WIRING.md](./WIRING.md)** & **[wiring-diagram.svg](./wiring-diagram.svg)** — Panduan kabel/solder lengkap untuk mode baterai + saklar.
6. **[WIRING_TEST_MOTOR.md](./WIRING_TEST_MOTOR.md)** & **[wiring-test-motor.svg](./wiring-test-motor.svg)** — Panduan kabel khusus saat mengetes motor di meja (ESP32 dari USB laptop, motor dari baterai 7.4V).
