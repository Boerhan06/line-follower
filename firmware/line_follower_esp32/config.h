#pragma once
#include <Arduino.h>

// ============================================================================
// KONFIGURASI HARDWARE ESP32-WROOM-32 DEVKIT (ESP32 BIASA)
// Pinout disesuaikan dengan wiring TB6612FNG + 5x IR Analog (ADC1) + Flame + Kipas MOSFET.
// Pin STBY pada TB6612FNG disambung langsung ke 3V3.
// ============================================================================

// --- Wi-Fi Access Point (ESP32 membuat Wi-Fi sendiri; bisa Dual Mode gabung router) ---
#define WIFI_AP_SSID          "LineFollower-ESP32"
#define WIFI_AP_PASS          "12345678"
#define WIFI_AP_CHANNEL       6       // Channel 6 lebih jarang bentrok dibanding Channel 1

// --- Motor Driver TB6612FNG (Motor A = Kiri, Motor B = Kanan) ---
// CATATAN: Pin STBY TB6612FNG langsung sambung ke 3V3!
#define PIN_MOTOR_PWMA        18
#define PIN_MOTOR_AIN1        16
#define PIN_MOTOR_AIN2        17
#define PIN_MOTOR_STBY        -1      // -1 = STBY disambung langsung ke 3V3
#define PIN_MOTOR_BIN1        21
#define PIN_MOTOR_BIN2        22
#define PIN_MOTOR_PWMB        19

// Arah putaran motor (Kiri normal, Kanan inverted sesuai wiring fisik)
#define INVERT_MOTOR_LEFT     false
#define INVERT_MOTOR_RIGHT    true

// PWM Motor (1 kHz: torsi start kuat di PWM rendah untuk motor DC TT / N20)
#define MOTOR_PWM_FREQ        1000
#define MOTOR_PWM_RES         8       // 8-bit: 0..255
#define MOTOR_CH_LEFT         0
#define MOTOR_CH_RIGHT        1
#define MOTOR_MIN_PWM         55      // Kompensasi dead-zone motor DC agar roda dalam tidak macet saat belok
#define MOTOR_RAMP_STEP       45      // Soft-start cepat (~25ms per tikungan, redam lonjakan arus brownout)

// --- Sensor Garis IR (5 Channel Analog AO: Kiri Jauh -> Kanan Jauh) ---
// Semua berada di ADC1 (aman saat Wi-Fi aktif). GPIO 34, 35, 36 adalah input-only (tanpa pull-up internal).
#define LINE_SENSOR_COUNT     5
static const uint8_t LINE_SENSOR_PINS[LINE_SENSOR_COUNT] = {32, 33, 34, 35, 36};

// false = nilai ADC TINGGI (> threshold) dianggap garis hitam (sesuai sensor 60-100 putih vs 1000+ hitam)
// true  = nilai ADC RENDAH (< threshold) dianggap garis hitam (bisa dibalik live dari dashboard kapan saja)
#define LINE_ACTIVE_LOW       false
#define DEFAULT_LINE_THRESH   600     // Ambang batas default 12-bit (0..4095) sebelum kalibrasi 4 detik

// --- Sensor Api (Flame Sensor DO) ---
#define PIN_FLAME_SENSOR      27      // GPIO 27 (INPUT_PULLUP, aktif LOW saat ada api)
#define FLAME_USE_ANALOG      false
#define FLAME_ACTIVE_LOW      true
#define FLAME_ANALOG_THRESH   1800

// --- Kipas Pemadam via Modul MOSFET ---
#define PIN_FAN_MOSFET        25      // GPIO 25 (HIGH = ON, mendukung PWM 1 kHz)
#define FAN_PWM_FREQ          1000
#define FAN_PWM_RES           8       // 8-bit: 0..255
#define FAN_PWM_CH            2
#define FAN_AUTO_PWM_PCT      100     // Kecepatan kipas saat pemadaman otomatis (0..100%)
#define FAN_COOLDOWN_MS       1500    // Kipas tetap nyala 1.5 detik setelah api padam

// --- Tombol Fisik Bawaan ESP32 DevKit (BOOT = GPIO 0, aktif LOW) ---
#define PIN_BOOT_BUTTON       0
#define BOOT_LONG_PRESS_MS    1800    // Tahan >= 1.8 detik untuk mulai Kalibrasi 4 detik
#define BOOT_AUTO_DELAY_MS    1000    // Jeda 1 detik sebelum mulai Auto agar tangan sempat menjauh

// --- Parameter Default PID & Kecepatan (PID Diskrit 200 Hz) ---
#define DEFAULT_KP              22.0f
#define DEFAULT_KI              0.0f
#define DEFAULT_KD              12.0f
#define DEFAULT_BASE_SPEED      115     // Mulai 115 (100-120) saat uji tikungan 90° & gap; naikkan bertahap di dashboard
#define MANUAL_WATCHDOG_MS      1200    // Auto-stop motor jika tidak ada perintah manual

// --- Manuver Jalur (State Machine: FOLLOW / ADVANCE / PIVOT / GAP) ---
#define ADVANCE_SPEED           110     // Kecepatan maju menuju titik tikungan
#define ADVANCE_MS              70      // KALIBRASI: waktu maju = jarak sensor ke poros roda / kecepatan
#define PIVOT_SPEED             120     // Putar di tempat closed-loop sampai sensor tengah S3 kena garis
#define PIVOT_MIN_MS            40      // Waktu minimum pivot normal sebelum boleh berhenti
#define PIVOT_UTURN_MIN_MS      250     // Waktu minimum putar balik 180° sebelum boleh berhenti
#define PIVOT_TIMEOUT_MS        900     // Batas aman satu arah sapu sebelum balik arah
#define GAP_SPEED               120     // Kecepatan maju lurus melintasi garis putus
#define GAP_MAX_MS              600     // KALIBRASI: panjang gap / kecepatan x 1.3 (lewat ini = jalan buntu -> U-turn)
#define LOST_CORNER_WINDOW_MS   120     // Jika S1/S5 baru aktif <120ms lalu hilang -> tikungan tajam, bukan gap
#define JUNCTION_PREFER_STRAIGHT true   // Di persimpangan/cabang: true = lanjut lurus, false = belok ke cabang
#define JUNCTION_DEFAULT_DIR    -1      // Simpang T tanpa garis lurus: -1 kiri, +1 kanan
#define UTURN_DIR               -1      // Arah putar balik 180° di jalan buntu: -1 kiri, +1 kanan
#define SPEED_DROP_PER_ERR      10      // Kecepatan turun otomatis saat error besar (-4..+4 -> turun maks ~40 PWM)
#define MIN_FOLLOW_SPEED        90      // Batas bawah kecepatan ikut garis saat koreksi tajam
