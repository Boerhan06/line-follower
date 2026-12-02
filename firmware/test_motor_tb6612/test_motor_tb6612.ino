#include <Arduino.h>

// ============================================================================
// SKETCH TES MOTOR N20 + TB6612FNG (ESP32-S3 DAYA USB LAPTOP, MOTOR BATERAI 7.4V)
// Pinout sama persis dengan firmware utama agar tidak perlu bongkar kabel lagi.
// ============================================================================

#define PIN_PWMA  11
#define PIN_AIN1  12
#define PIN_AIN2  13
#define PIN_STBY  14
#define PIN_BIN1  15
#define PIN_BIN2  16
#define PIN_PWMB  17

#define PWM_FREQ  20000
#define PWM_RES   8       // 0..255
#define CH_LEFT   0
#define CH_RIGHT  1

// Kompatibilitas ESP32 Arduino Core 2.x dan 3.x
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  #define PWM_ATTACH(pin, freq, res, ch) ledcAttach(pin, freq, res)
  #define PWM_WRITE(pin, ch, duty)       ledcWrite(pin, duty)
#else
  #define PWM_ATTACH(pin, freq, res, ch) do { ledcSetup(ch, freq, res); ledcAttachPin(pin, ch); } while (0)
  #define PWM_WRITE(pin, ch, duty)       ledcWrite(ch, duty)
#endif

int testSpeed = 120; // Kecepatan awal aman untuk N20 (0..255)

void setChannel(uint8_t in1, uint8_t in2, uint8_t pwmPin, uint8_t ch, int speed) {
  speed = constrain(speed, -255, 255);
  if (speed > 0) {
    digitalWrite(in1, HIGH);
    digitalWrite(in2, LOW);
    PWM_WRITE(pwmPin, ch, speed);
  } else if (speed < 0) {
    digitalWrite(in1, LOW);
    digitalWrite(in2, HIGH);
    PWM_WRITE(pwmPin, ch, -speed);
  } else {
    digitalWrite(in1, LOW);
    digitalWrite(in2, LOW);
    PWM_WRITE(pwmPin, ch, 0);
  }
}

void driveMotors(int leftSpeed, int rightSpeed) {
  setChannel(PIN_AIN1, PIN_AIN2, PIN_PWMA, CH_LEFT, leftSpeed);
  setChannel(PIN_BIN1, PIN_BIN2, PIN_PWMB, CH_RIGHT, rightSpeed);
}

void stopMotors() {
  digitalWrite(PIN_AIN1, HIGH);
  digitalWrite(PIN_AIN2, HIGH);
  digitalWrite(PIN_BIN1, HIGH);
  digitalWrite(PIN_BIN2, HIGH);
  PWM_WRITE(PIN_PWMA, CH_LEFT, 0);
  PWM_WRITE(PIN_PWMB, CH_RIGHT, 0);
}

void printMenu() {
  Serial.println();
  Serial.println("=== TES MOTOR TB6612FNG + 2x N20 (ESP32-S3) ===");
  Serial.print("Kecepatan PWM saat ini: "); Serial.println(testSpeed);
  Serial.println("Perintah lewat Serial Monitor (115200 baud):");
  Serial.println("  [1] Motor KIRI (A)  Maju");
  Serial.println("  [2] Motor KIRI (A)  Mundur");
  Serial.println("  [3] Motor KANAN (B) Maju");
  Serial.println("  [4] Motor KANAN (B) Mundur");
  Serial.println("  [w] Kedua Motor MAJU");
  Serial.println("  [s] Kedua Motor MUNDUR");
  Serial.println("  [a] Putar KIRI");
  Serial.println("  [d] Putar KANAN");
  Serial.println("  [x] STOP / REM");
  Serial.println("  [t] Urutan Tes Otomatis (tiap langkah 1.5 detik)");
  Serial.println("  [+] Tambah PWM (+20)   [-] Kurangi PWM (-20)");
  Serial.println("===============================================");
}

void runAutoSequence() {
  Serial.println(">> Mulai urutan tes otomatis...");

  Serial.println("1/5: Motor KIRI Maju");
  driveMotors(testSpeed, 0);
  delay(1500);
  stopMotors();
  delay(500);

  Serial.println("2/5: Motor KIRI Mundur");
  driveMotors(-testSpeed, 0);
  delay(1500);
  stopMotors();
  delay(500);

  Serial.println("3/5: Motor KANAN Maju");
  driveMotors(0, testSpeed);
  delay(1500);
  stopMotors();
  delay(500);

  Serial.println("4/5: Motor KANAN Mundur");
  driveMotors(0, -testSpeed);
  delay(1500);
  stopMotors();
  delay(500);

  Serial.println("5/5: KEDUA Motor Maju");
  driveMotors(testSpeed, testSpeed);
  delay(1500);
  stopMotors();

  Serial.println(">> Tes otomatis selesai (STOP).");
}

void setup() {
  Serial.begin(115200);
  delay(400);

  pinMode(PIN_AIN1, OUTPUT);
  pinMode(PIN_AIN2, OUTPUT);
  pinMode(PIN_BIN1, OUTPUT);
  pinMode(PIN_BIN2, OUTPUT);
  pinMode(PIN_STBY, OUTPUT);

  PWM_ATTACH(PIN_PWMA, PWM_FREQ, PWM_RES, CH_LEFT);
  PWM_ATTACH(PIN_PWMB, PWM_FREQ, PWM_RES, CH_RIGHT);

  // Aktifkan TB6612FNG namun mulai dalam keadaan STOP agar aman
  digitalWrite(PIN_STBY, HIGH);
  stopMotors();

  printMenu();
}

void loop() {
  if (!Serial.available()) return;

  char c = Serial.read();
  if (c == '\r' || c == '\n') return;

  switch (c) {
    case '1':
      Serial.println("-> Motor KIRI (A) Maju");
      driveMotors(testSpeed, 0);
      break;
    case '2':
      Serial.println("-> Motor KIRI (A) Mundur");
      driveMotors(-testSpeed, 0);
      break;
    case '3':
      Serial.println("-> Motor KANAN (B) Maju");
      driveMotors(0, testSpeed);
      break;
    case '4':
      Serial.println("-> Motor KANAN (B) Mundur");
      driveMotors(0, -testSpeed);
      break;
    case 'w':
    case 'W':
      Serial.println("-> Kedua Motor MAJU");
      driveMotors(testSpeed, testSpeed);
      break;
    case 's':
    case 'S':
      Serial.println("-> Kedua Motor MUNDUR");
      driveMotors(-testSpeed, -testSpeed);
      break;
    case 'a':
    case 'A':
      Serial.println("-> Putar KIRI");
      driveMotors(-testSpeed, testSpeed);
      break;
    case 'd':
    case 'D':
      Serial.println("-> Putar KANAN");
      driveMotors(testSpeed, -testSpeed);
      break;
    case 'x':
    case 'X':
      Serial.println("-> STOP");
      stopMotors();
      break;
    case 't':
    case 'T':
      runAutoSequence();
      break;
    case '+':
      testSpeed = constrain(testSpeed + 20, 60, 255);
      Serial.print("-> Kecepatan PWM: "); Serial.println(testSpeed);
      break;
    case '-':
      testSpeed = constrain(testSpeed - 20, 60, 255);
      Serial.print("-> Kecepatan PWM: "); Serial.println(testSpeed);
      break;
    default:
      printMenu();
      break;
  }
}
