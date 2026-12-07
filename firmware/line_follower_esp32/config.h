#pragma once
#include <Arduino.h>

// ============================================================================
// KONFIGURASI HARDWARE ESP32-WROOM-32 DEVKIT (ESP32 BIASA)
// Pinout: TB6612FNG + 5x IR Analog (ADC1) + Flame DO + Kipas MOSFET.
// Tuning khusus: Motor DC Kuning TT + LiPo 2S (7.4V) di keramik/banner + Left-Hand Rule.
// ============================================================================

// --- Wi-Fi Access Point (ESP32 membuat Wi-Fi sendiri; bisa Dual Mode gabung router) ---
#define WIFI_AP_SSID            "LineFollower-ESP32"
#define WIFI_AP_PASS            "12345678"
#define WIFI_AP_CHANNEL         6       // Channel 6 lebih jarang bentrok dibanding Channel 1

// --- Motor Driver TB6612FNG (Motor A = Kiri, Motor B = Kanan) ---
// CATATAN: Pin STBY TB6612FNG langsung sambung ke 3V3!
#define PIN_MOTOR_PWMA          18
#define PIN_MOTOR_AIN1          16
#define PIN_MOTOR_AIN2          17
#define PIN_MOTOR_STBY          -1      // -1 = STBY disambung langsung ke 3V3
#define PIN_MOTOR_BIN1          21
#define PIN_MOTOR_BIN2          22
#define PIN_MOTOR_PWMB          19

// Arah putaran motor (Kiri normal, Kanan inverted sesuai wiring fisik)
#define INVERT_MOTOR_LEFT       false
#define INVERT_MOTOR_RIGHT      true

// PWM Motor (1 kHz: torsi start kuat di PWM rendah untuk motor DC kuning TT)
#define MOTOR_PWM_FREQ          1000
#define MOTOR_PWM_RES           8       // 8-bit: 0..255
#define MOTOR_CH_LEFT           0
#define MOTOR_CH_RIGHT          1
#define MOTOR_MIN_PWM           65      // Kompensasi dead-zone motor kuning TT agar tidak macet saat belok
#define MOTOR_RAMP_STEP         45      // Soft-start cepat (~25ms per tikungan, redam lonjakan arus brownout)

// --- Sensor Garis IR (5 Channel Analog AO: Kiri Jauh -> Kanan Jauh) ---
// Semua berada di ADC1 (aman saat Wi-Fi aktif). GPIO 34, 35, 36 input-only (tanpa pull-up internal).
#define LINE_SENSOR_COUNT       5
static const uint8_t LINE_SENSOR_PINS[LINE_SENSOR_COUNT] = {32, 33, 34, 35, 36};

// false = nilai ADC TINGGI (> threshold) dianggap garis hitam (sesuai sensor 60-100 putih vs 1000+ hitam)
#define LINE_ACTIVE_LOW         false
#define DEFAULT_LINE_THRESH     600     // Ambang batas default 12-bit (0..4095) sebelum kalibrasi 4 detik

// --- Sensor Api (Flame Sensor DO) ---
#define PIN_FLAME_SENSOR        27      // GPIO 27 (INPUT_PULLUP, aktif LOW saat ada api)
#define FLAME_USE_ANALOG        false
#define FLAME_ACTIVE_LOW        true
#define FLAME_ANALOG_THRESH     1800

// --- Kipas Pemadam via Modul MOSFET ---
#define PIN_FAN_MOSFET          25      // GPIO 25 (HIGH = ON, mendukung PWM 1 kHz)
#define FAN_PWM_FREQ            1000
#define FAN_PWM_RES             8       // 8-bit: 0..255
#define FAN_PWM_CH              2
#define FAN_AUTO_PWM_PCT        100     // Kecepatan kipas saat pemadaman otomatis (0..100%)
#define FLAME_DEBOUNCE_MS       100     // Api wajib stabil >=100ms (cegah false trigger noise motor)
#define FAN_COOLDOWN_MS         1500    // Kipas tetap nyala 1.5 detik setelah api padam
#define STOP_AFTER_FIRE_DONE    true    // Berhenti total setelah api padam ("API PADAM - SELESAI")

// --- Tombol Fisik Bawaan ESP32 DevKit (BOOT = GPIO 0, aktif LOW) ---
#define PIN_BOOT_BUTTON         0
#define BOOT_LONG_PRESS_MS      1800    // Tahan >= 1.8 detik untuk mulai Kalibrasi 4 detik
#define BOOT_AUTO_DELAY_MS      1000    // Jeda 1 detik sebelum mulai Auto agar tangan sempat menjauh

// --- Parameter Default PID & Kecepatan (Tuning Motor Kuning TT + LiPo 2S di Keramik/Banner) ---
#define DEFAULT_KP              22.0f
#define DEFAULT_KI              0.0f
#define DEFAULT_KD              12.0f
#define DEFAULT_BASE_SPEED      110     // Aman anti-selip untuk motor kuning TT di lantai keramik licin
#define MANUAL_WATCHDOG_MS      1200    // Auto-stop motor jika tidak ada perintah manual

// --- Manuver Jalur (State Machine: FOLLOW / MELENGKUNG / TUMPUL / 90 / LANCIP / GAP) ---
#define ADVANCE_SPEED           100     // Kecepatan maju pelan menuju poros titik tikungan 90 deg
#define ADVANCE_MS              85      // KALIBRASI: waktu maju 90 deg = jarak sensor ke poros roda / kecepatan
#define ACUTE_ADVANCE_MS        95      // Waktu maju ke ujung sudut lancip (V-turn) sebelum pivot tajam
#define PIVOT_BRAKE_MS          35      // Jeda rem 35ms sebelum pivot agar roda kuning tidak selip di keramik
#define PIVOT_SPEED             110     // Putar di tempat closed-loop untuk 90 deg & garis hilang
#define ACUTE_PIVOT_SPEED       120     // Putar lebih tegas untuk sudut lancip (belok balik 120-150 deg)
#define PIVOT_MIN_MS            55      // Waktu minimum pivot 90 deg (sesudah rem) sebelum boleh berhenti
#define PIVOT_ACUTE_MIN_MS      165     // Waktu minimum sudut lancip agar tidak tersangkut kaki garis masuk
#define PIVOT_UTURN_MIN_MS      280     // Waktu minimum putar balik 180 deg (sesudah rem) sebelum boleh berhenti
#define PIVOT_TIMEOUT_MS        950     // Batas aman satu arah sapu sebelum balik arah
#define GAP_SPEED               110     // Kecepatan maju lurus melintasi garis putus
#define GAP_MAX_MS              500     // KALIBRASI: panjang gap / kecepatan x 1.3 (lewat ini = jalan buntu -> U-turn)
#define LOST_CORNER_WINDOW_MS   130     // Jika S1/S5 baru aktif <130ms lalu hilang -> tikungan tajam, bukan gap
#define LEFT_HAND_RULE          true    // Prioritas persimpangan: KIRI > LURUS > KANAN > PUTAR BALIK 180
#define JUNCTION_DEFAULT_DIR    -1      // Arah default simpang T tanpa lurus: -1 kiri, +1 kanan
#define UTURN_DIR               -1      // Arah putar balik 180 di jalan buntu: -1 kiri, +1 kanan
#define SPEED_DROP_PER_ERR      8       // Kecepatan turun otomatis saat error besar (-4..+4 -> turun maks ~32 PWM)
#define MIN_FOLLOW_SPEED        85      // Batas bawah kecepatan ikut garis saat melengkung / sudut tumpul
#define CURVE_STEER_ALPHA       0.72f   // Filter halus kemudi melengkung (0.5=sangat lembut, 1.0=tanpa filter)
#define OBTUSE_ERR_THRESH       2.15f   // Ambang |error| untuk masuk mode belok sudut tumpul progresif
#define OBTUSE_TURN_BOOST       1.22f   // Penguat koreksi belok di sudut tumpul (120-150 deg) tanpa pivot kaku
