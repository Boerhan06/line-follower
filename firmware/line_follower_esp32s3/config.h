#pragma once
#include <Arduino.h>

// ============================================================================
// KONFIGURASI HARDWARE ESP32-S3 SUPERMINI (100% PIN LUAR: GPIO 1..13)
// Pin STBY pada TB6612FNG disambung langsung ke 3V3 untuk hemat 1 GPIO.
// ============================================================================

// --- Wi-Fi Access Point (ESP32-S3 membuat Wi-Fi sendiri) ---
#define WIFI_AP_SSID      "LineFollower-S3"
#define WIFI_AP_PASS      "12345678"
#define WIFI_AP_CHANNEL   6       // Channel 6 lebih jarang bentrok dengan router rumah dibanding Channel 1

// --- Motor Driver TB6612FNG (2x Motor N20) ---
// Motor A = Kiri, Motor B = Kanan
// CATATAN: Pin STBY TB6612FNG langsung sambung ke 3V3!
#define PIN_MOTOR_PWMA    8
#define PIN_MOTOR_AIN1    9
#define PIN_MOTOR_AIN2    10
#define PIN_MOTOR_STBY    -1      // -1 = STBY disambung langsung ke 3V3
#define PIN_MOTOR_BIN1    11
#define PIN_MOTOR_BIN2    12
#define PIN_MOTOR_PWMB    13

// Set true jika arah putaran motor terbalik saat maju
#define INVERT_MOTOR_LEFT   false
#define INVERT_MOTOR_RIGHT  true

// PWM Motor (1kHz mengikuti referensi: torsi start kuat di PWM rendah untuk motor DC TT/N20)
#define MOTOR_PWM_FREQ      1000
#define MOTOR_PWM_RES       8       // 8-bit: 0..255
#define MOTOR_CH_LEFT       0
#define MOTOR_CH_RIGHT      1
#define MOTOR_MIN_PWM       55      // Kompensasi dead-zone motor DC (PWM < 55 dipetakan ke 55..255 agar tidak macet saat belok)
#define MOTOR_RAMP_STEP     45      // Soft-start cepat (~25ms per tikungan, tetap redam lonjakan arus brownout)

// --- Sensor Garis IR (5 Channel: Kiri Jauh -> Kanan Jauh) ---
// Menggunakan GPIO 1..5 (semua pin luar ESP32-S3 SuperMini)
#define LINE_SENSOR_COUNT   5
static const uint8_t LINE_SENSOR_PINS[LINE_SENSOR_COUNT] = {1, 2, 3, 4, 5};

// true = modul IR mengeluarkan LOW saat mendeteksi garis hitam (umum pada TCRT5000)
// false = modul IR mengeluarkan HIGH saat mendeteksi garis hitam
#define LINE_ACTIVE_LOW     true

// --- Sensor Api (Flame Sensor) ---
#define PIN_FLAME_SENSOR    6       // GPIO 6 (pin luar, mendukung digital & ADC1)
#define FLAME_USE_ANALOG    false   // Ubah true jika memakai pin AO (analog)
#define FLAME_ACTIVE_LOW    true    // Modul sensor api digital umumnya LOW saat ada api
#define FLAME_ANALOG_THRESH 1800    // Threshold ADC (0..4095) jika FLAME_USE_ANALOG true

// --- Kipas Pemadam via MOSFET (N-Channel Logic-Level, misal IRLZ44N / AO3400) ---
#define PIN_FAN_MOSFET      7       // GPIO 7 (pin luar; resistor gate 220 ohm + pulldown 10k)
#define FAN_PWM_FREQ        1000    // 1kHz cocok untuk kontrol kecepatan kipas DC via MOSFET
#define FAN_PWM_RES         8       // 8-bit: 0..255
#define FAN_PWM_CH          2
#define FAN_AUTO_PWM_PCT    100     // Kecepatan kipas saat pemadaman otomatis (0..100%)
#define FAN_COOLDOWN_MS     1500    // Kipas tetap nyala 1.5 detik setelah api padam

// --- Tombol Fisik Bawaan ESP32-S3 SuperMini (BOOT = GPIO 0, aktif LOW) ---
#define PIN_BOOT_BUTTON     0
#define BOOT_LONG_PRESS_MS  1800    // Tahan >= 1.8 detik untuk mulai Kalibrasi 4 detik
#define BOOT_AUTO_DELAY_MS  1000    // Jeda 1 detik sebelum mulai Auto agar tangan sempat menjauh

// --- Parameter Default PID & Kecepatan (disesuaikan dari referensi kode Line-Following-Robot) ---
#define DEFAULT_KP              22.0f
#define DEFAULT_KI              0.0f
#define DEFAULT_KD              12.0f
#define DEFAULT_BASE_SPEED      115     // Mulai 115 (100-120) saat uji tikungan 90° & gap; naikkan bertahap di dashboard
#define MANUAL_WATCHDOG_MS      1200    // Auto-stop motor jika tidak ada perintah manual

// --- Manuver Jalur (State Machine: FOLLOW / ADVANCE / PIVOT / GAP) ---
#define ADVANCE_SPEED           110
#define ADVANCE_MS              70
#define PIVOT_SPEED             120
#define PIVOT_MIN_MS            40
#define PIVOT_UTURN_MIN_MS      250
#define PIVOT_TIMEOUT_MS        900
#define GAP_SPEED               120
#define GAP_MAX_MS              600
#define LOST_CORNER_WINDOW_MS   120
#define JUNCTION_PREFER_STRAIGHT true
#define JUNCTION_DEFAULT_DIR    -1
#define UTURN_DIR               -1
#define SPEED_DROP_PER_ERR      10
#define MIN_FOLLOW_SPEED        90
