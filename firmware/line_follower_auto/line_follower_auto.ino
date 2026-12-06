#include <Arduino.h>

// ============================================================================
// LINE FOLLOWER STANDALONE — ESP32-S3 SUPERMINI (100% PIN LUAR: GPIO 1..13)
// Cara pakai: Upload ke ESP32-S3 SuperMini -> Cabut USB -> Nyalakan Saklar
//             Baterai 7.4V -> Robot tunggu 2 detik lalu OTOMATIS jalan!
// ============================================================================

// --- 1. PINOUT ESP32-S3 SUPERMINI (PIN LUAR SAJA) ---
// 5 Sensor Garis IR: S1 (Kiri Jauh) -> S5 (Kanan Jauh)
const uint8_t IR_PINS[5] = {1, 2, 3, 4, 5};

// Motor Driver TB6612FNG (STBY wajib di-jumper langsung ke 3V3!)
#define PIN_PWMA  8
#define PIN_AIN1  9
#define PIN_AIN2  10
#define PIN_BIN1  11
#define PIN_BIN2  12
#define PIN_PWMB  13

// Opsional: Sensor Api & Kipas MOSFET (tetap aman walau belum dipasang)
#define ENABLE_FLAME_FAN  true    // Ubah false jika belum pasang sensor api & kipas
#define PIN_FLAME         6       // DO sensor api (aktif LOW saat ada api)
#define PIN_FAN_MOSFET    7       // Gate MOSFET kipas (via R 220 ohm + pulldown 10k)

// --- 2. PENGATURAN POLARITAS & ARAH MOTOR ---
#define LINE_ACTIVE_LOW     true  // true = sensor LOW saat di garis hitam (umum TCRT5000)
#define FLAME_ACTIVE_LOW    true  // true = sensor api LOW saat mendeteksi api
#define INVERT_MOTOR_LEFT   false // Ubah true jika motor kiri mundur saat harusnya maju
#define INVERT_MOTOR_RIGHT  true  // Motor kanan dibalik agar sejajar dengan motor kiri

// --- 3. PARAMETER PID & KECEPATAN (SESUAIKAN DENGAN LINTASAN) ---
const float KP = 38.0f;           // Respons belok (naikkan jika kurang tajam)
const float KI = 0.0f;            // Biasanya 0 untuk line follower standar
const float KD = 18.0f;           // Peredam goyang/osilasi (naikkan jika oleng)
const int   BASE_SPEED = 135;     // Kecepatan dasar 0..255 (aman untuk N20)
const int   MAX_SPEED  = 210;     // Batas maksimum PWM motor
const int   SEARCH_SPEED = 150;   // Kecepatan putar cepat saat mencari garis yang hilang
const unsigned long SWEEP_FLIP_MS = 1200; // Balik arah sapu jika belum ketemu dalam 1.2 detik

// --- 4. PENGATURAN PWM & WAKTU ---
#define STARTUP_DELAY_MS  2000    // Jeda 2 detik setelah saklar ON sebelum jalan
#define FAN_COOLDOWN_MS   1500    // Kipas tetap nyala 1.5 detik setelah api padam
#define MOTOR_PWM_FREQ    20000
#define MOTOR_PWM_RES     8
#define CH_LEFT           0
#define CH_RIGHT          1

// Kompatibilitas ESP32 Arduino Core 2.x dan 3.x
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  #define PWM_ATTACH(pin, freq, res, ch) ledcAttach(pin, freq, res)
  #define PWM_WRITE(pin, ch, duty)       ledcWrite(pin, duty)
#else
  #define PWM_ATTACH(pin, freq, res, ch) do { ledcSetup(ch, freq, res); ledcAttachPin(pin, ch); } while (0)
  #define PWM_WRITE(pin, ch, duty)       ledcWrite(ch, duty)
#endif

// Variabel internal PID & status
float lastError = 0.0f;
float integral  = 0.0f;
int   lastDir   = 0;              // -1 = terakhir kiri, +1 = terakhir kanan
unsigned long lastTick = 0;

bool extinguishing = false;
unsigned long flameClearedAt = 0;

// --- FUNGSI MOTOR TB6612FNG ---
void setMotorChannel(uint8_t in1, uint8_t in2, uint8_t pwmPin, uint8_t ch, int spd) {
  spd = constrain(spd, -MAX_SPEED, MAX_SPEED);
  if (spd > 0) {
    digitalWrite(in1, HIGH);
    digitalWrite(in2, LOW);
    PWM_WRITE(pwmPin, ch, spd);
  } else if (spd < 0) {
    digitalWrite(in1, LOW);
    digitalWrite(in2, HIGH);
    PWM_WRITE(pwmPin, ch, -spd);
  } else {
    digitalWrite(in1, LOW);
    digitalWrite(in2, LOW);
    PWM_WRITE(pwmPin, ch, 0);
  }
}

void driveMotors(int leftSpd, int rightSpd) {
  int l = INVERT_MOTOR_LEFT  ? -leftSpd  : leftSpd;
  int r = INVERT_MOTOR_RIGHT ? -rightSpd : rightSpd;
  setMotorChannel(PIN_AIN1, PIN_AIN2, PIN_PWMA, CH_LEFT, l);
  setMotorChannel(PIN_BIN1, PIN_BIN2, PIN_PWMB, CH_RIGHT, r);
}

void brakeMotors() {
  digitalWrite(PIN_AIN1, HIGH);
  digitalWrite(PIN_AIN2, HIGH);
  digitalWrite(PIN_BIN1, HIGH);
  digitalWrite(PIN_BIN2, HIGH);
  PWM_WRITE(PIN_PWMA, CH_LEFT, 0);
  PWM_WRITE(PIN_PWMB, CH_RIGHT, 0);
}

// --- FUNGSI SENSOR ---
bool isFlameDetected() {
  if (!ENABLE_FLAME_FAN) return false;
  int raw = digitalRead(PIN_FLAME);
  return FLAME_ACTIVE_LOW ? (raw == LOW) : (raw == HIGH);
}

void setFan(bool on) {
  digitalWrite(PIN_FAN_MOSFET, on ? HIGH : LOW);
}

// Mengembalikan true jika minimal 1 sensor mendeteksi garis
bool readLineError(float &errorOut) {
  static const float weights[5] = {-2.0f, -1.0f, 0.0f, 1.0f, 2.0f};
  float sum = 0.0f;
  int active = 0;

  for (int i = 0; i < 5; i++) {
    int raw = digitalRead(IR_PINS[i]);
    bool onLine = LINE_ACTIVE_LOW ? (raw == LOW) : (raw == HIGH);
    if (onLine) {
      sum += weights[i];
      active++;
    }
  }

  if (active == 0) {
    return false;
  }

  errorOut = sum / active;
  if (errorOut < -0.1f) lastDir = -1;
  else if (errorOut > 0.1f) lastDir = 1;
  return true;
}

void setup() {
  Serial.begin(115200);

  // Inisialisasi 5 sensor garis IR
  for (int i = 0; i < 5; i++) {
    pinMode(IR_PINS[i], INPUT);
  }

  // Inisialisasi sensor api (INPUT_PULLUP mencegah false trigger jika belum dipasang)
  pinMode(PIN_FLAME, FLAME_ACTIVE_LOW ? INPUT_PULLUP : INPUT_PULLDOWN);

  // Inisialisasi MOSFET kipas dalam keadaan MATI
  pinMode(PIN_FAN_MOSFET, OUTPUT);
  setFan(false);

  // Inisialisasi motor TB6612FNG
  pinMode(PIN_AIN1, OUTPUT);
  pinMode(PIN_AIN2, OUTPUT);
  pinMode(PIN_BIN1, OUTPUT);
  pinMode(PIN_BIN2, OUTPUT);
  PWM_ATTACH(PIN_PWMA, MOTOR_PWM_FREQ, MOTOR_PWM_RES, CH_LEFT);
  PWM_ATTACH(PIN_PWMB, MOTOR_PWM_FREQ, MOTOR_PWM_RES, CH_RIGHT);
  brakeMotors();

  // Jeda aman 2 detik setelah saklar baterai dinyalakan
  delay(STARTUP_DELAY_MS);
  lastTick = millis();
}

void loop() {
  unsigned long now = millis();
  if (now - lastTick < 5) return; // Loop PID 200 Hz (setiap 5 ms)
  float dt = (now - lastTick) / 1000.0f;
  lastTick = now;

  // 1. Prioritas utama: cek sensor api
  if (isFlameDetected()) {
    extinguishing = true;
    flameClearedAt = 0;
    brakeMotors();
    setFan(true);
    return;
  }

  if (extinguishing) {
    if (flameClearedAt == 0) flameClearedAt = now;
    brakeMotors();
    if (now - flameClearedAt < FAN_COOLDOWN_MS) {
      return;
    }
    extinguishing = false;
    setFan(false);
  }

  // 2. Baca 5 sensor garis IR dan hitung PID
  static unsigned long lineLostAt = 0;
  static bool wasLost = false;
  float error = 0.0f;
  bool onTrack = readLineError(error);

  if (!onTrack) {
    if (lineLostAt == 0) lineLostAt = now;
    unsigned long lostMs = now - lineLostAt;
    wasLost = true;
    integral = 0.0f;

    int dir = (lastDir < 0) ? -1 : 1;
    if (lostMs >= SWEEP_FLIP_MS && lostMs < SWEEP_FLIP_MS * 3UL) {
      dir = -dir;
    }
    if (dir < 0) {
      driveMotors(-SEARCH_SPEED, SEARCH_SPEED);
    } else {
      driveMotors(SEARCH_SPEED, -SEARCH_SPEED);
    }
    return;
  }

  if (wasLost) {
    integral = 0.0f;
    lastError = error;
    wasLost = false;
  }
  lineLostAt = 0;

  integral = constrain(integral + error * dt, -25.0f, 25.0f);
  float derivative = (error - lastError) / dt;
  lastError = error;

  float correction = (KP * error) + (KI * integral) + (KD * derivative);
  int leftSpd  = constrain((int)(BASE_SPEED + correction), -MAX_SPEED, MAX_SPEED);
  int rightSpd = constrain((int)(BASE_SPEED - correction), -MAX_SPEED, MAX_SPEED);

  driveMotors(leftSpd, rightSpd);
}
