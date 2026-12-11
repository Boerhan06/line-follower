# Wiring Lengkap: ESP32-WROOM-32 DevKit (ESP32 Biasa) — Mobil Elmo

Panduan skema kabel lengkap untuk **ESP32 biasa (`ESP32-WROOM-32 DevKit`, 30-pin / 38-pin)** yang dipasangkan dengan firmware khusus [line_follower_esp32.ino](../firmware/line_follower_esp32/line_follower_esp32.ino) & [config.h](../firmware/line_follower_esp32/config.h).

- **Board:** ESP32-WROOM-32 DevKit (`CP210x` / `CH340`)
- **Sensor Garis:** 5x Sensor IR Analog (`AO`, TCRT5000) pada `ADC1` (`GPIO 32, 33, 34, 35, 36`)
- **Motor:** 2x Motor DC Gearbox Kuning (TT) / N20 + Driver **TB6612FNG**
- **Pemadam Api:** Sensor Api (`DO`) + Kipas 4010 via Modul MOSFET Driver (Optocoupler)
- **Wi-Fi AP & OTA:** `LineFollower-ESP32` (password `12345678`, `http://192.168.4.1`, WebSocket port `81`, Web OTA `/update` & `/api/ota`)

![Diagram Wiring Lengkap ESP32-WROOM-32, TB6612FNG, Motor & Sensor](./wiring-esp32-wroom32.svg)

---

## 1. Jalur Daya dari Baterai 7.4V + Saklar Utama

Dengan skema ini, **1 saklar utama** menghidupkan ESP32-WROOM-32, driver motor TB6612FNG, 5 sensor garis, sensor api, dan kipas MOSFET secara bersamaan.

![Detail Wiring Sumber Daya Baterai 7.4V, Saklar, dan Buck 5V](./wiring-sumber-daya.svg)

```mermaid
flowchart LR
  BAT["Baterai LiPo 2S 7.4V (+)"] --> SW["Saklar Utama ON/OFF"]
  SW -->|"+7.4V (kabel tebal)"| BUCK["Step-Down Buck 5V 3A (IN+)"]
  SW -->|"+7.4V (kabel tebal)"| VM["TB6612FNG (VM)"]
  SW -->|"+7.4V"| MOS["Modul MOSFET (+) & Kipas 4010 (+)"]
  BUCK -->|"+5.0V (cek multimeter)"| CAP["Kapasitor Elco 470uF-1000uF (5V-GND, disarankan)"]
  CAP -->|"+5.0V"| ESPVIN["ESP32-WROOM-32 (VIN / 5V)"]
  ESPVIN -->|"Regulator Internal -> 3V3"| RAIL33["Jalur 3.3V (3V3)"]
  RAIL33 --> TBVCC["TB6612FNG (VCC + STBY)"]
  RAIL33 --> IRVCC["5x Sensor Garis IR (VCC)"]
  RAIL33 --> FLAMEVCC["Sensor Api (VCC)"]
```

### Aturan Penting Jalur Daya & Anti-Brownout
1. **Setel Buck Converter ke tepat `5.0V`** menggunakan multimeter *sebelum* menyambungkan `OUT+` ke pin **`VIN` / `5V`** pada ESP32-WROOM-32.
2. **Jangan pernah** menghubungkan `+7.4V` baterai langsung ke `VIN`, `5V`, atau `3V3` ESP32-WROOM-32.
3. **Semua `VCC` sensor wajib ambil dari `3V3` (BUKAN `5V`):** pin input ESP32 maksimal `3.3V`. Memberi `5V` ke sensor IR / sensor api berisiko merusak pin ADC dan membuat Wi-Fi tidak stabil.
4. **Common Ground (WAJIB):** Satukan semua kabel hitam/negatif (**`GND`**) dari Baterai `(-)`, Buck `IN-/OUT-`, ESP32 `GND`, TB6612FNG `GND`, 5x Sensor IR `GND`, Sensor Api `GND`, dan terminal `-` / `GND` Modul MOSFET.
5. **Anti-Brownout Motor Kuning TT (Sangat Disarankan):** Pasang kapasitor elco **`470µF – 1000µF` (10V/16V)** di antara **`VIN (5V)` dan `GND`** dekat ESP32 (kaki `+` ke `5V`, kaki garis putih `-` ke `GND`), serta gunakan kabel lebih tebal untuk jalur `+7.4V` & `GND` utama.
6. **Saat Upload via USB Laptop:** Matikan **Saklar Baterai (`OFF`)** dulu agar daya USB tidak bentrok dengan Buck 5V.

---

## 2. Peta Pin Lengkap ESP32-WROOM-32

```mermaid
flowchart LR
  subgraph SENS["Input Sensor (Kiri ke Kanan)"]
    IR1["IR1 Kiri (AO)"] --> G32["GPIO 32 (ADC1)"]
    IR2["IR2 (AO)"] --> G33["GPIO 33 (ADC1)"]
    IR3["IR3 Tengah (AO)"] --> G34["GPIO 34 (ADC1, Input-Only)"]
    IR4["IR4 (AO)"] --> G35["GPIO 35 (ADC1, Input-Only)"]
    IR5["IR5 Kanan (AO)"] --> G36["GPIO 36 / VP (ADC1, Input-Only)"]
    FLM["Flame Sensor (DO)"] --> G27["GPIO 27 (INPUT_PULLUP)"]
  end

  subgraph OUT["Output Motor & Kipas"]
    G18["GPIO 18"] --> PWMA["TB6612 PWMA (Kiri)"]
    G16["GPIO 16"] --> AIN1["TB6612 AIN1 (Kiri)"]
    G17["GPIO 17"] --> AIN2["TB6612 AIN2 (Kiri)"]
    G21["GPIO 21"] --> BIN1["TB6612 BIN1 (Kanan)"]
    G22["GPIO 22"] --> BIN2["TB6612 BIN2 (Kanan)"]
    G19["GPIO 19"] --> PWMB["TB6612 PWMB (Kanan)"]
    G25["GPIO 25"] --> FAN["MOSFET PWM (Kipas 4010)"]
  end
```

### A. 5x Sensor Garis IR Analog (`ADC1`: `GPIO 32` – `GPIO 36`)

Urutan dilihat dari **belakang robot menghadap ke depan** (seperti menyetir mobil):

| Sensor | Pin Modul TCRT5000 | Sambung ke ESP32-WROOM-32 | Posisi & Bobot Error |
|---|---|---|---|
| **Semua Sensor** | `VCC` | **`3V3`** | Wajib `3.3V` (jangan `5V`) |
| **Semua Sensor** | `GND` | **`GND`** Bersama | Ground |
| **IR1 (`S1`)** | `AO` *(atau `DO`)* | **`GPIO 32`** | Paling Kiri (`-4`) |
| **IR2 (`S2`)** | `AO` *(atau `DO`)* | **`GPIO 33`** | Kiri Tengah (`-2`) |
| **IR3 (`S3`)** | `AO` *(atau `DO`)* | **`GPIO 34`** | Tengah (`0`) |
| **IR4 (`S4`)** | `AO` *(atau `DO`)* | **`GPIO 35`** | Kanan Tengah (`+2`) |
| **IR5 (`S5`)** | `AO` *(atau `DO`)* | **`GPIO 36`** *(label **`VP`** / **`SVP`** di board)* | Paling Kanan (`+4`) |

> **Catatan Teknis ESP32-WROOM-32:**
> - Seluruh pin `GPIO 32, 33, 34, 35, 36` berada di blok **`ADC1`**, sehingga **100% aman dibaca saat Wi-Fi aktif** (tidak bentrok dengan `ADC2`).
> - Pin `GPIO 34, 35, 36` adalah pin **input-only** tanpa resistor *pull-up* internal. Di firmware [sensors.h](../firmware/line_follower_esp32/sensors.h), kelimanya sudah diatur memakai `pinMode(pin, INPUT)` dan `analogSetPinAttenuation(pin, ADC_11db)`.
> - Disarankan memakai pin **`AO` (Analog Out)** supaya fitur **Kalibrasi 4 Detik** & slider **Threshold ADC** di dashboard bekerja maksimal. Tinggi ideal kepala sensor dari lantai: **0,5 – 1 cm** tegak lurus ke bawah.

---

### B. Motor Driver TB6612FNG + 2x Motor DC (`GPIO 16, 17, 18, 19, 21, 22`)

| Pin TB6612FNG | Sambung ke | Keterangan |
|---|---|---|
| `VM` | **`+7.4V`** (setelah Saklar) | Daya utama motor DC |
| `VCC` | **`3V3`** ESP32-WROOM-32 | Tegangan logika `3.3V` |
| `STBY` | **`3V3`** (jumper langsung ke `VCC`) | Wajib `HIGH` agar driver aktif |
| `GND` | **`GND`** Bersama | Satukan semua pin `GND` TB6612FNG |
| `PWMA` | **`GPIO 18`** | PWM kecepatan Motor Kiri (A) |
| `AIN1` | **`GPIO 16`** *(label **`RX2`** di beberapa board)* | Arah 1 Motor Kiri (A) |
| `AIN2` | **`GPIO 17`** *(label **`TX2`** di beberapa board)* | Arah 2 Motor Kiri (A) |
| `BIN1` | **`GPIO 21`** | Arah 1 Motor Kanan (B) |
| `BIN2` | **`GPIO 22`** | Arah 2 Motor Kanan (B) |
| `PWMB` | **`GPIO 19`** | PWM kecepatan Motor Kanan (B) |
| `AO1`, `AO2` | **Motor Kiri** | `INVERT_MOTOR_LEFT = false` |
| `BO1`, `BO2` | **Motor Kanan** | `INVERT_MOTOR_RIGHT = true` (sudah disesuaikan di `config.h`) |

---

### C. Sensor Api & Modul MOSFET Kipas (`GPIO 27` & `GPIO 25`)

![Detail Wiring Modul MOSFET dan Kipas 4010](./wiring-mosfet-kipas.svg)

| Komponen | Pin / Terminal | Sambung ke | Keterangan |
|---|---|---|---|
| **Sensor Api** | `VCC` / `GND` | **`3V3`** / **`GND`** Bersama | Wajib `3.3V` |
| **Sensor Api** | `DO` | **`GPIO 27`** | Aktif `LOW` saat mendeteksi api (`INPUT_PULLUP`, debounce `100 ms`) |
| **Modul MOSFET (Hijau)** | **`PWM`** | **`GPIO 25`** ESP32-WROOM-32 | Sinyal pemicu kipas (`HIGH = ON`, mendukung PWM `1 kHz`) |
| **Modul MOSFET (Hijau)** | **`GND`** | **`GND`** ESP32-WROOM-32 | Ground sinyal |
| **Modul MOSFET (Biru)** | **`+`** | **Kabel Merah `(+)` Baterai 7.4V** + **Kabel Merah `(+)` Kipas 4010** | Gabungkan kedua kabel merah masuk terminal `+` |
| **Modul MOSFET (Biru)** | **`LOAD`** | **Kabel Hitam `(-)` Kipas 4010** | Jalur negatif kipas yang dikontrol MOSFET |
| **Modul MOSFET (Biru)** | **`-`** | **Kabel Hitam `(-)` Baterai 7.4V** | Ground baterai |

---

### D. Tombol Fisik Onboard (`BOOT` = `GPIO 0`)

Tidak perlu kabel tambahan — langsung menggunakan tombol **`BOOT`** bawaan di papan ESP32-WROOM-32 DevKit:
- **Klik singkat (1×):** Toggle mode **`AUTO`** ↔ **`SIAGA`** (ada jeda aman `1 detik` sebelum jalan `AUTO`).
- **Tekan tahan `≥ 1,8 detik`:** Memulai **Kalibrasi 5 Sensor Garis (4 detik)** lalu otomatis simpan ke Flash NVS.

---

## 3. Perintah Build & Upload Khusus ESP32-WROOM-32

```bash
# 1. Upload pertama kali via kabel USB (otomatis 115200 baud, cocok untuk CP210x / CH340)
npm run upload:esp32

# 2. Build file .bin saja ke firmware/bin/esp32/line_follower_esp32.ino.bin
npm run build:esp32

# 3. Update berikutnya tanpa kabel lewat Wi-Fi OTA (konek ke LineFollower-ESP32 dulu)
npm run upload:esp32:wifi
```

Setelah menyala, sambungkan Wi-Fi ke **`LineFollower-ESP32`** (password **`12345678`**), buka dashboard Next.js (`npm run hahay` → `http://localhost:3001`) atau langsung `http://192.168.4.1`, lalu lakukan urutan tes: **Manual → Urutan `S1..S5` & Kalibrasi 4 detik → Sensor Api → Auto**.
