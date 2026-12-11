# Firmware Utama V17 Kp+ OTA (`ESP32-WROOM-32`)

Folder khusus ini berisi kode utama V17 Kp+ Integrated yang sudah dilengkapi OTA (Wi-Fi upload), pemadaman api otomatis oleh kipas, dan putar cari garis terus-menerus sesuai arah garis terakhir terlihat (kanan / kiri).

- File sketch Arduino: [`v17_kp_plus_ota.ino`](./v17_kp_plus_ota.ino)
- Hasil build `.bin`: [`v17_kp_plus_ota.ino.bin`](../bin/v17/v17_kp_plus_ota.ino.bin)

## Perintah Terminal (Upload USB & Wi-Fi)

Jalankan dari folder root `d:\Projek\2026\line-follower`:

1. **Upload lewat kabel USB (otomatis cari port COM):**
   ```powershell
   npm run v17:usb
   ```
   Jika ingin menentukan port COM secara manual (misalnya `COM12`):
   ```powershell
   npm run v17:usb -- COM12
   ```

2. **Upload lewat Wi-Fi (OTA, tanpa kabel USB):**
   - Nyalakan ESP32 lalu sambungkan Wi-Fi laptop ke **`LineFollower-ESP32`** (password **`12345678`**).
   - Jalankan:
   ```powershell
   npm run v17:wifi
   ```
   (Atau upload manual `.bin` lewat browser di **`http://192.168.4.1/update`**.)

3. **Compile `.bin` saja (tanpa upload):**
   ```powershell
   npm run v17:bin
   ```

## Fitur Tambahan Terbaru

1. **Kipas Otomatis Saat Flame Sensor (`GPIO27`) Deteksi Api:**
   - Default aktif di mode **`AUTO`** (`AUTO FIRE`) dan **`MANUAL`** (`Kipas otomatis menyala di mode MANUAL`).
   - Mode **`TEST API`** langsung aktif tanpa error jika ingin menguji sensor api & kipas berulang kali.
   - Setelah api padam (`> 1.3 detik`), kipas otomatis mati kembali.

2. **Terus Muter Cari Garis Sesuai Arah Terakhir:**
   - Saat robot kehilangan garis di mode **`AUTO`**, robot menjembatani gap singkat (`70 ms` jika keluar ujung tepi, `220 ms` jika hilang dari tengah).
   - Setelah itu robot langsung berputar di tempat (`MUTER KIRI` atau `MUTER KANAN`) sesuai posisi garis terakhir yang terlihat sebelum hilang.
   - Mode **`Terus muter sampai garis ketemu lagi`** aktif secara default (mengabaikan timeout 1200 ms) hingga sensor tengah (`IR2`/`IR3`/`IR4`) menangkap garis kembali.
