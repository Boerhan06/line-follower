# Firmware Utama V17 Kp+ OTA (`ESP32-WROOM-32`)

Folder ini berisi firmware utama **V17 Kp+ Integrated** untuk **ESP32-WROOM-32 DevKit** yang sudah dilengkapi Web OTA (`/update` & `/api/ota`), ArduinoOTA, pemadaman api otomatis oleh kipas MOSFET, kontrol Analog Arc 200 Hz, dan pemulihan garis terus-menerus sesuai arah garis terakhir terlihat.

- **Sketch Arduino**: [`v17_kp_plus_ota.ino`](./v17_kp_plus_ota.ino)
- **Hasil Build `.bin`**: [`v17_kp_plus_ota.ino.bin`](../bin/v17/v17_kp_plus_ota.ino.bin)
- **Script Build & Upload**: [`upload-esp.js`](../../upload-esp.js) (target `v17`, FQBN `esp32:esp32:esp32:UploadSpeed=115200`)

> [!NOTE]
> Saat menjalankan perintah `npm run v17:*`, `upload-esp.js` otomatis menyinkronkan file root `ESP32_WROOM32_TB6612_5IR_Analog_V17KpPlus_Integrated (1).ino` ke `v17_kp_plus_ota.ino` jika file root memiliki waktu modifikasi lebih baru (> 1 detik) dan isinya berbeda.

---

## Pinout Hardware (`ESP32-WROOM-32 DevKit`)

| Komponen | Pin ESP32 | Keterangan |
| :--- | :--- | :--- |
| **IR1 – IR5 (Analog AO, kiri → kanan)** | `GPIO32, 33, 34, 35, 36` | Semua menggunakan `ADC1` (`ADC_11db`); `GPIO34–36` input-only |
| **Motor Kiri (TB6612FNG Channel A)** | `PWMA=18`, `AIN1=16`, `AIN2=17` | `BALIK_KIRI = false` (normal) |
| **Motor Kanan (TB6612FNG Channel B)** | `PWMB=19`, `BIN1=21`, `BIN2=22` | `BALIK_KANAN = true` (inverted) |
| **TB6612FNG Power / Standby** | `STBY=3V3`, `VCC=3V3` | `VM` ke suplai motor; semua `GND` terhubung bersama |
| **Sensor Flame (DO)** | `GPIO27` | `INPUT_PULLUP`, aktif `LOW` |
| **Kipas (Modul MOSFET)** | `GPIO25` | `HIGH = ON`, `LOW = OFF` |

---

## Koneksi Wi-Fi & Endpoint Penting

Saat ESP32 menyala, ia membuat Access Point Wi-Fi berikut:
- **SSID**: `LineFollower-ESP32`
- **Password**: `12345678`
- **IP / Dashboard Web**: `http://192.168.4.1`

Endpoint diagnostik & OTA bawaan:
- `http://192.168.4.1/update` — Halaman web untuk upload file `.bin` secara manual.
- `POST http://192.168.4.1/api/ota` — Endpoint REST upload `.bin` (`multipart/form-data` field `firmware`), dipakai oleh `npm run v17:wifi`.
- `http://192.168.4.1/sensors` — JSON telemetry 5 IR, status flame, kipas, mode, dan frekuensi sampling (`Hz`).
- `http://192.168.4.1/flame-debug` — JSON pembacaan langsung `digitalRead(27)` tanpa filter/debounce.
- **ArduinoOTA**: Hostname `LineFollower-ESP32`, password `12345678` (aktif saat mode **`MANUAL`** dan motor berhenti).

---

## Perintah Terminal (Build, Upload USB & Wi-Fi OTA)

Jalankan dari folder root project (`line-follower/`). Pastikan **Arduino IDE** terinstal karena `upload-esp.js` memanggil `arduino-cli.exe` dari direktori instalasi Arduino IDE.

1. **Compile & Upload lewat Kabel USB** (otomatis mendeteksi port COM):
   ```powershell
   npm run v17:usb
   ```
   Atau tentukan port COM secara manual (misalnya `COM12`):
   ```powershell
   npm run v17:usb -- COM12
   ```

2. **Compile & Upload lewat Wi-Fi OTA** (tanpa kabel USB):
   - Sambungkan Wi-Fi laptop ke **`LineFollower-ESP32`** (password **`12345678`**).
   - Jalankan:
     ```powershell
     npm run v17:wifi
     ```
   - Jika ingin menargetkan IP lain selain `192.168.4.1`:
     ```powershell
     npm run v17:wifi -- 192.168.4.1
     ```

3. **Compile `.bin` Saja (Tanpa Upload)**:
   ```powershell
   npm run v17:bin
   ```
   File hasil build akan tersimpan di `firmware/bin/v17/v17_kp_plus_ota.ino.bin` dan bisa di-upload langsung lewat:
   - Browser: buka **`http://192.168.4.1/update`**
   - PowerShell (`curl.exe`):
     ```powershell
     curl.exe -X POST -F "firmware=@firmware/bin/v17/v17_kp_plus_ota.ino.bin" http://192.168.4.1/api/ota
     ```

---

## Fitur Utama Firmware

1. **Kontrol Garis Analog Arc (`200 Hz`) & Kalibrasi 6 Detik**
   - Pembacaan 5 sensor IR dilakukan setiap `5000 µs` (`200 Hz`) dengan filter eksponensial (`SENSOR_FILTER_ALPHA = 0.65`) dan PWM hardware LEDC (`1000 Hz`, 8-bit).
   - Kalibrasi analog selama 6 detik menyimpan batas putih–hitam tiap sensor ke NVS (`Preferences`) agar tetap tersimpan setelah restart.

2. **Pemadaman Api Otomatis (`GPIO27` + Kipas `GPIO25`)**
   - **`AUTO` (`AUTO FIRE`)**: saat sensor flame mendeteksi api stabil (`LOW`), motor berhenti (`FIRE_BRAKE`), kipas menyala (`FIRE_FAN`), lalu berhenti otomatis setelah api padam atau mencapai batas waktu `fireFanMaxMs`.
   - **`MANUAL`**: kipas bisa dites manual lewat tombol **FAN ON (MANUAL)** (`/fan?set=on`), atau otomatis menyala saat opsi *Auto Fire di Manual* aktif.
   - **`TEST API`**: roda diam; robot hanya memantau sensor flame dan menyalakan kipas berulang kali untuk pengujian.

3. **Pemulihan Garis Terus-Menerus (*Continuous Line Search*)**
   - Saat kehilangan garis di mode **`AUTO`**, robot menjembatani gap singkat (`70 ms` jika keluar ujung tepi, `220 ms` jika hilang dari tengah).
   - Setelah melewati gap, robot berputar di tempat (`MUTER KIRI` atau `MUTER KANAN`) sesuai arah garis terakhir yang terlihat.
   - Opsi **`Terus muter sampai garis ketemu lagi`** aktif secara default hingga sensor menangkap garis kembali.

---

## Troubleshooting Singkat

- **Sensor flame tidak terdeteksi di dashboard**: buka `http://192.168.4.1/flame-debug` dan arahkan api ke sensor. Jika nilai `raw` tetap `1` (tidak berubah ke `0`), periksa kabel **DO → GPIO27**, **GND bersama**, atau putar trimpot sensitivitas pada modul sensor flame.
- **Status web `FAN ON` tapi kipas fisik tidak berputar**: pastikan **GND ESP32** terhubung ke **GND baterai kipas**, cek polaritas kipas, dan pastikan modul MOSFET dapat ter-trigger oleh sinyal **3.3V** dari `GPIO25` (beberapa modul optocoupler membutuhkan trigger 5V).
- **Mode `AUTO` / `TEST API` tiba-tiba berhenti sendiri**: firmware memiliki failsafe `AUTO_BROWSER_FAILSAFE_MS` yang mengembalikan robot ke `MANUAL` jika halaman dashboard ditutup atau koneksi polling `/sensors` terputus.
- **OTA gagal terhubung**: pastikan laptop terhubung ke Wi-Fi `LineFollower-ESP32` (tidak sedang memakai Wi-Fi internet lain) dan robot tidak sedang berjalan kencang (ArduinoOTA hanya aktif saat `MANUAL` dan motor berhenti).
