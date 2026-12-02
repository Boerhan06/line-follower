#pragma once
#include <Arduino.h>

// ============================================================================
// KONFIGURASI HARDWARE ESP32-S3 LINE FOLLOWER + PEMADAM API
// Semua pin dipilih dari GPIO aman ESP32-S3 (menghindari strapping, USB, PSRAM)
// ============================================================================

// --- Wi-Fi Access Point (ESP32-S3 membuat Wi-Fi sendiri) ---
#define WIFI_AP_SSID      "LineFollower-S3"
#define WIFI_AP_PASS      "12345678"
#define WIFI_AP_CHANNEL   1

// --- Motor Driver TB6612FNG (2x Motor N20) ---
// Motor A = Kiri, Motor B = Kanan
#define PIN_MOTOR_PWMA    11
#define PIN_MOTOR_AIN1    12
#define PIN_MOTOR_AIN2    13
#define PIN_MOTOR_STBY    14
#define PIN_MOTOR_BIN1    15
#define PIN_MOTOR_BIN2    16
#define PIN_MOTOR_PWMB    17

// Set true jika arah putaran motor terbalik saat maju
#define INVERT_MOTOR_LEFT   false
#define INVERT_MOTOR_RIGHT  false

// PWM Motor (TB6612FNG mendukung hingga 100kHz; 20kHz senyap untuk N20)
#define MOTOR_PWM_FREQ      20000
#define MOTOR_PWM_RES       8       // 8-bit: 0..255
#define MOTOR_CH_LEFT       0
#define MOTOR_CH_RIGHT      1

// --- Sensor Garis IR (5 Channel: Kiri Jauh -> Kanan Jauh) ---
// Menggunakan GPIO 4..8 (semua mendukung digital & ADC1 di ESP32-S3)
#define LINE_SENSOR_COUNT   5
static const uint8_t LINE_SENSOR_PINS[LINE_SENSOR_COUNT] = {4, 5, 6, 7, 8};

// true = modul IR mengeluarkan LOW saat mendeteksi garis hitam (umum pada TCRT5000)
// false = modul IR mengeluarkan HIGH saat mendeteksi garis hitam
#define LINE_ACTIVE_LOW     true

// --- Sensor Api (Flame Sensor) ---
#define PIN_FLAME_SENSOR    9       // GPIO 9 (ADC1_CH8, bisa digital atau analog)
#define FLAME_USE_ANALOG    false   // Ubah true jika memakai pin AO (analog)
#define FLAME_ACTIVE_LOW    true    // Modul sensor api digital umumnya LOW saat ada api
#define FLAME_ANALOG_THRESH 1800    // Threshold ADC (0..4095) jika FLAME_USE_ANALOG true

// --- Kipas Pemadam via MOSFET (N-Channel Logic-Level, misal IRLZ44N / AO3400) ---
#define PIN_FAN_MOSFET      10      // Gate MOSFET (gunakan resistor gate 220 ohm + pulldown 10k)
#define FAN_PWM_FREQ        1000    // 1kHz cocok untuk kontrol kecepatan kipas DC via MOSFET
#define FAN_PWM_RES         8       // 8-bit: 0..255
#define FAN_PWM_CH          2
#define FAN_AUTO_PWM_PCT    100     // Kecepatan kipas saat pemadaman otomatis (0..100%)
#define FAN_COOLDOWN_MS     1500    // Kipas tetap nyala 1.5 detik setelah api padam

// --- Parameter Default PID & Kecepatan ---
#define DEFAULT_KP          38.0f
#define DEFAULT_KI          0.0f
#define DEFAULT_KD          18.0f
#define DEFAULT_BASE_SPEED  135     // 0..255 (aman untuk N20)
#define MANUAL_WATCHDOG_MS  600     // Auto-stop motor jika tidak ada perintah manual
