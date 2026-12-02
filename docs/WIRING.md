# Detail Wiring ESP32-S3 Line Follower + Pemadam Api

Dokumen ini menjelaskan skema pengkabelan lengkap untuk sistem robot line follower pemadam api berbasis **ESP32-S3**, **TB6612FNG**, **2x Motor N20**, **Sensor Garis IR 5-Channel**, **Sensor Api**, dan **Kipas DC via N-Channel MOSFET**.

Seluruh pemetaan pin di bawah cocok 100% dengan [config.h](../firmware/line_follower_esp32s3/config.h).

---

## Diagram Wiring

![Wiring Diagram ESP32-S3 Line Follower](./wiring-diagram.svg)

---

## 1. Distribusi Daya (Power Supply)

Gunakan baterai **LiPo 2S (7.4V)** atau baterai 2x 18650 seri (7.4V nominal) ditambah **Step-Down Buck Converter 5V (min. 2A–3A)** untuk menyuplai ESP32-S3 agar tidak terjadi *brownout* saat motor N20 dan kipas menyala bersamaan.

```mermaid
flowchart LR
  BAT["Baterai LiPo 2S (7.4V)"] --> SW["Saklar Utama"]
  SW -->|"+7.4V"| VM["TB6612FNG (VM)"]
  SW -->|"+7.4V"| FAN["Kipas DC (+)"]
  SW -->|"+7.4V"| BUCK["Buck Converter 5V 3A"]
  BUCK -->|"+5V"| ESP["ESP32-S3 (5V / VIN)"]
  ESP -->|"+3.3V"| TBVCC["TB6612FNG (VCC)"]
  ESP -->|"+3.3V"| IRVCC["Sensor Garis IR (VCC)"]
  ESP -->|"+3.3V"| FLAMEVCC["Sensor Api (VCC)"]
```

> **Penting:** Satukan semua jalur negatif (**GND**) dari baterai, buck converter, ESP32-S3, TB6612FNG, sensor garis, sensor api, dan pin Source MOSFET menjadi satu **Common Ground**.

---

## 2. Tabel Wiring Lengkap

### A. Motor Driver TB6612FNG + 2x Motor N20 (Pin Luar SuperMini: GPIO 8..13)

| Pin TB6612FNG | Terhubung ke | Keterangan |
|---|---|---|
| `VM` | `+7.4V` (Baterai) | Daya motor N20 (sesuaikan dengan rating motor, misal 6V–7.4V) |
| `VCC` | `3.3V` ESP32-S3 SuperMini | Tegangan logika TB6612FNG (wajib 3.3V agar aman untuk ESP32-S3) |
| `STBY` | `3.3V` (Jumper ke `VCC`) | Disambung langsung ke 3.3V agar hemat 1 GPIO di SuperMini |
| `GND` | `GND` Bersama | Ground bersama |
| `PWMA` | `GPIO 8` | Sinyal PWM kecepatan Motor Kiri (20 kHz) |
| `AIN1` | `GPIO 9` | Kontrol arah 1 Motor Kiri |
| `AIN2` | `GPIO 10` | Kontrol arah 2 Motor Kiri |
| `BIN1` | `GPIO 11` | Kontrol arah 1 Motor Kanan |
| `BIN2` | `GPIO 12` | Kontrol arah 2 Motor Kanan |
| `PWMB` | `GPIO 13` | Sinyal PWM kecepatan Motor Kanan (20 kHz) |
| `AO1`, `AO2` | Motor N20 Kiri | Jika arah maju terbalik, tukar kabel `AO1/AO2` atau set `INVERT_MOTOR_LEFT true` di `config.h` |
| `BO1`, `BO2` | Motor N20 Kanan | Jika arah maju terbalik, tukar kabel `BO1/BO2` atau set `INVERT_MOTOR_RIGHT true` di `config.h` |

### B. Sensor Garis IR (5-Channel, misal TCRT5000 / BFD-1000)

| Pin Sensor IR | Terhubung ke | Posisi Sensor |
|---|---|---|
| `VCC` | `3.3V` ESP32-S3 SuperMini | Suplai sensor (gunakan 3.3V agar output digital aman untuk ESP32-S3) |
| `GND` | `GND` Bersama | Ground bersama |
| `S1` / `OUT1` | `GPIO 1` | Paling Kiri (`bobot -2`) |
| `S2` / `OUT2` | `GPIO 2` | Kiri (`bobot -1`) |
| `S3` / `OUT3` | `GPIO 3` | Tengah (`bobot 0`) |
| `S4` / `OUT4` | `GPIO 4` | Kanan (`bobot +1`) |
| `S5` / `OUT5` | `GPIO 5` | Paling Kanan (`bobot +2`) |

> Jika modul sensor IR kamu mengeluarkan `HIGH` saat mendeteksi garis hitam, ubah `#define LINE_ACTIVE_LOW false` di `config.h`.

### C. Sensor Api (Flame Sensor)

| Pin Sensor Api | Terhubung ke | Keterangan |
|---|---|---|
| `VCC` | `3.3V` ESP32-S3 SuperMini | Wajib 3.3V agar output tidak melebihi batas tegangan GPIO ESP32-S3 |
| `GND` | `GND` Bersama | Ground bersama |
| `DO` | `GPIO 6` | Mode default digital (`LOW` saat ada api). Putar trimpot di modul untuk atur jarak deteksi |
| `AO` *(opsional)* | `GPIO 6` | Jika ingin pembacaan analog ADC, sambungkan `AO` ke `GPIO 6` dan ubah `#define FLAME_USE_ANALOG true` di `config.h` |

### D. Rangkaian Kipas Pemadam via N-Channel MOSFET

Gunakan **Logic-Level N-Channel MOSFET** yang bisa terbuka penuh di tegangan gate 3.3V (rekomendasi: **AO3400**, **IRL540N**, **IRLZ44N**, atau modul MOSFET driver 3.3V/5V).

| Komponen / Pin | Terhubung ke | Fungsi |
|---|---|---|
| `GPIO 7` -> Resistor `220 Ω` | **Gate (G)** MOSFET | Membatasi arus inrush kapasitansi gate dari pin ESP32-S3 |
| **Gate (G)** -> Resistor `10k Ω` | `GND` | Pulldown agar kipas tetap **MATI** saat ESP32-S3 booting/reset |
| **Source (S)** MOSFET | `GND` Bersama | Jalur balik arus kipas ke ground baterai |
| **Drain (D)** MOSFET | Kabel **Negatif (-)** Kipas | Low-side switching (memutus/menyambung jalur negatif kipas) |
| Kabel **Positif (+)** Kipas | `+7.4V` (atau `+5V` sesuai rating kipas) | Suplai daya kipas |
| **Diode Flyback** (`1N5819` / `1N4007`) | Paralel dengan kipas: **Katoda (garis putih)** ke `+` Kipas, **Anoda** ke `Drain (-)` Kipas | Melindungi MOSFET dari lonjakan tegangan balik (*back-EMF*) saat kipas dimatikan |

---

## 3. Checklist Keamanan Sebelum Menyalakan

1. **Cek tegangan Buck Converter** dengan multimeter (pastikan tepat `5.0V`) sebelum menyambungkannya ke pin `5V` ESP32-S3.
2. **Jangan hubungkan `7.4V` (`VM`) ke pin `3.3V`, `5V`, atau GPIO ESP32-S3**.
3. **Pastikan semua `GND` tersambung bersama**; tanpa common ground, sinyal PWM ke TB6612FNG dan MOSFET tidak akan bekerja dengan benar.
4. **Cek polaritas Diode Flyback** pada kipas: garis putih (katoda) wajib di sisi positif kipas agar tidak terjadi hubung singkat (*short circuit*).
5. **Uji bertahap lewat Dashboard**:
   - Masuk mode **Manual**, tekan **Maju** sebentar untuk memastikan kedua motor N20 berputar ke depan.
   - Uji tombol **Kipas** untuk memastikan MOSFET aktif dan kipas berputar kencang.
   - Dekatkan korek api sebentar ke sensor api untuk memverifikasi indikator di dashboard berubah menjadi **API TERDETEKSI**.
