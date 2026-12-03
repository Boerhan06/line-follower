# 03 — Program ESP32-S3 & Panduan PID untuk Orang Awam

Di dalam folder `firmware/`, tersedia **3 jenis program (sketch Arduino)** yang dibedakan berdasarkan tujuannya. Kamu cukup memilih dan meng-upload **satu** sesuai kebutuhan saat itu.

---

## Klasifikasi 3 Program ESP32-S3

| Nama Folder / File | Kapan Dipakai? | Cara Kerja |
|---|---|---|
| **[line_follower_esp32s3.ino](../firmware/line_follower_esp32s3/line_follower_esp32s3.ino)** | **Mode Utama + Dashboard Web** (mobil berjalan sambil terhubung ke laptop/HP). | Memancarkan Wi-Fi `LineFollower-S3` (`192.168.4.1`), bisa diatur mode **Auto/Manual**, **tuning PID langsung dari dashboard**, dan setelan PID **tersimpan permanen di Flash**. |
| **[line_follower_auto.ino](../firmware/line_follower_auto/line_follower_auto.ino)** | **Mode Lomba / Langsung Jalan** (tanpa Wi-Fi, paling ringan & responsif 200 Hz). | Begitu saklar baterai dinyalakan (`ON`), mobil menunggu 2 detik lalu **langsung otomatis mengikuti garis** & memadamkan api. |
| **[test_motor_tb6612.ino](../firmware/test_motor_tb6612/test_motor_tb6612.ino)** | **Khusus Tes Awal Motor** di meja sebelum pasang sensor. | Menguji arah putaran roda kiri dan kanan lewat kabel USB (`npm run usb`). |

---

## Apa Itu PID? (Penjelasan Tanpa Rumus Rumit)

Bayangkan kamu sedang **menyetir mobil di tengah jalan lurus**, lalu mobil sedikit miring ke kanan. Cara otakmu memutar setir agar kembali ke tengah itulah yang disebut **PID**:

- **`Kp` (Proportional — Seberapa Kuat Membelok):**
  Semakin jauh mobil melenceng dari garis, semakin kuat setir dibanting balik.
  - Terlalu kecil -> mobil telat belok dan keluar di tikungan tajam.
  - Terlalu besar -> mobil zig-zag / goyang kiri-kanan berlebihan.
- **`Ki` (Integral — Koreksi Kemiringan Menetap):**
  Memperbaiki penyimpangan kecil yang terjadi terus-menerus (misal satu motor sedikit lebih lemah dari motor satunya). Untuk kebanyakan line follower mini, **`Ki = 0`** sudah cukup bagus.
- **`Kd` (Derivative — Peredam / Rem Goyang):**
  Melihat seberapa cepat mobil sedang bergerak kembali ke tengah, lalu mengerem belokan tepat waktu supaya tidak kebablasan ke sisi seberang.
  - Ini kunci agar laju mobil **halus dan stabil**, tidak goyang seperti ular.
- **`Base PWM` (Kecepatan Dasar `0–255`):**
  Kecepatan jalan mobil saat berada lurus di tengah garis. Mulai dari angka aman (`120–140`), baru naikkan pelan-pelan setelah mobil stabil.

---

## Panduan Cepat Menyetel PID (Gejala & Solusi)

Kamu tidak perlu upload ulang kode saat menyetel PID jika memakai firmware utama + dashboard **Mobil Elmo** — cukup geser slider lalu klik **Simpan PID** (otomatis tersimpan ke memori Flash ESP32-S3).

| Gejala Mobil di Lintasan | Penyebab Umum | Solusi di Dashboard |
|---|---|---|
| Mobil **keluar lintasan saat tikungan tajam** | Koreksi belok kurang kuat atau mobil terlalu cepat | Naikkan **`Kp`** bertahap (+5) atau turunkan **`Base PWM`** (-15). |
| Mobil **goyang / zig-zag terus** di garis lurus | `Kp` terlalu agresif atau peredam kurang | Naikkan **`Kd`** bertahap (+4) atau turunkan **`Kp`** sedikit. |
| Mobil **bergetar halus cepat** (jitter) | `Kd` terlalu tinggi | Turunkan **`Kd`** sedikit demi sedikit. |
| Mobil **terlalu lambat** padahal sudah sangat stabil | `Base PWM` masih rendah | Naikkan **`Base PWM`** (+10) lalu uji lagi di tikungan. |
| Salah satu roda **malah mundur** saat harusnya maju | Kabel motor terbalik | Tukar kabel motor di `AO1/AO2` (kiri) atau `BO1/BO2` (kanan), atau set `INVERT_MOTOR_LEFT/RIGHT true`. |

---

## Nilai Awal yang Disarankan (Default)

- `Kp = 38.0`
- `Ki = 0.0`
- `Kd = 18.0`
- `Base PWM = 135`
