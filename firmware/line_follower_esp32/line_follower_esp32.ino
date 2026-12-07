#include "config.h"
#include "dashboard.h"
#include "motor_tb6612.h"
#include "sensors.h"
#include "ws_server.h"
#include <Arduino.h>
#include <ArduinoOTA.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <Update.h>
#include <WebServer.h>
#include <WiFi.h>
#include <esp_wifi.h>

// Namespace Flash NVS khusus ESP32-WROOM-32
static const char *NVS_NS = "lf-w32";

enum RobotMode { MODE_IDLE = 0, MODE_AUTO, MODE_MANUAL };
enum LineState { LS_FOLLOW, LS_ADVANCE, LS_PIVOT, LS_GAP };
enum PivotKind { PK_NORMAL = 0, PK_ACUTE, PK_UTURN };
void enterState(LineState s);
void startPivot(int dir, PivotKind kind);

MotorTB6612 motors;
RobotSensors sensors;
WebServer server(80);
SimpleWSServer wsServer(81);
Preferences prefs;
unsigned long lastWsPushAt = 0;

// State robot
RobotMode currentMode = MODE_IDLE;
String robotState = "SIAGA";

// Parameter PID & kecepatan (dapat diubah live & disimpan ke Flash NVS)
float kp = DEFAULT_KP;
float ki = DEFAULT_KI;
float kd = DEFAULT_KD;
int baseSpeed = DEFAULT_BASE_SPEED;

void loadPidFromFlash() {
  prefs.begin(NVS_NS, true);
  int pidVer = prefs.getInt("pidVer", 1);
  if (pidVer >= 5) {
    kp = prefs.getFloat("kp", DEFAULT_KP);
    ki = prefs.getFloat("ki", DEFAULT_KI);
    kd = prefs.getFloat("kd", DEFAULT_KD);
    baseSpeed = prefs.getInt("spd", DEFAULT_BASE_SPEED);
  } else {
    kp = DEFAULT_KP;
    ki = DEFAULT_KI;
    kd = DEFAULT_KD;
    baseSpeed = DEFAULT_BASE_SPEED;
  }
  bool lEn = prefs.getBool("lEn", true);
  bool lLow = prefs.getBool("lLow", LINE_ACTIVE_LOW);
  uint8_t lMaskBits = prefs.getUChar("lMask", 0x1F);
  int lSens = prefs.getInt("lSens", 50);
  int lThr = prefs.getInt("lThr", DEFAULT_LINE_THRESH);

  int mins[LINE_SENSOR_COUNT];
  int maxs[LINE_SENSOR_COUNT];
  for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
    char kMin[8], kMax[8];
    snprintf(kMin, sizeof(kMin), "cMin%d", i);
    snprintf(kMax, sizeof(kMax), "cMax%d", i);
    mins[i] = prefs.getInt(kMin, 100);
    maxs[i] = prefs.getInt(kMax, 1200);
  }
  prefs.end();

  uint8_t maskArr[LINE_SENSOR_COUNT];
  for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
    maskArr[i] = (lMaskBits & (1 << i)) ? 1 : 0;
  }
  sensors.setLineConfig(lEn, lLow, maskArr, lSens, lThr);
  sensors.setCalibrationBounds(mins, maxs);
}

void savePidToFlash() {
  prefs.begin(NVS_NS, false);
  prefs.putInt("pidVer", 5);
  prefs.putFloat("kp", kp);
  prefs.putFloat("ki", ki);
  prefs.putFloat("kd", kd);
  prefs.putInt("spd", baseSpeed);
  prefs.end();
}

void saveLineConfigToFlash() {
  uint8_t bits = 0;
  for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
    if (sensors.lineMaskAt(i))
      bits |= (1 << i);
  }
  prefs.begin(NVS_NS, false);
  prefs.putBool("lEn", sensors.lineEnabled());
  prefs.putBool("lLow", sensors.lineActiveLow());
  prefs.putUChar("lMask", bits);
  prefs.putInt("lSens", sensors.sensitivityPct());
  prefs.putInt("lThr", sensors.manualThreshold());
  for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
    char kMin[8], kMax[8];
    snprintf(kMin, sizeof(kMin), "cMin%d", i);
    snprintf(kMax, sizeof(kMax), "cMax%d", i);
    prefs.putInt(kMin, sensors.calMinAt(i));
    prefs.putInt(kMax, sensors.calMaxAt(i));
  }
  prefs.end();
}

// PID internal & State Machine manuver jalur (FOLLOW / ADVANCE / PIVOT / GAP)
LineState lineState = LS_FOLLOW;
unsigned long lsSince = 0;
unsigned long lastOuterAt = 0;
unsigned long ignoreEventsUntil = 0;
unsigned long straightSince = 0;
int pivotDir = 1; // +1 kanan, -1 kiri
PivotKind pivotKind = PK_NORMAL;
bool pivotFlipped = false;
bool cornerL = false, cornerR = false;
bool advanceStraightChecked = false;
bool advanceStraightFound = false;
bool advanceForAcute = false;
int acuteHintDir = 0;
float steerFiltered = 0.0f;

float pidIntegral = 0.0f;
float pidLastError = 0.0f;
unsigned long lastControlTick = 0;

void enterState(LineState s) {
  lineState = s;
  lsSince = millis();
}

void resetLineLogic() {
  lineState = LS_FOLLOW;
  lsSince = millis();
  lastOuterAt = 0;
  ignoreEventsUntil = 0;
  straightSince = 0;
  pivotFlipped = false;
  pivotKind = PK_NORMAL;
  cornerL = false;
  cornerR = false;
  advanceStraightChecked = false;
  advanceStraightFound = false;
  advanceForAcute = false;
  acuteHintDir = 0;
  steerFiltered = 0.0f;
  pidIntegral = 0.0f;
  pidLastError = 0.0f;
}

// Pemadaman api otomatis (dengan debounce 100ms anti-noise motor)
bool extinguishing = false;
unsigned long flameSeenSince = 0;
unsigned long flameClearedAt = 0;

// Kontrol manual & watchdog
String manualCmd = "STOP";
int manualSpeed = DEFAULT_BASE_SPEED;
unsigned long lastManualCmdAt = 0;
int fanTargetPwm = FAN_AUTO_PWM_PCT;

// USB Serial bridge
String serialRxBuf = "";
unsigned long lastSerialTelemetryAt = 0;

// Tombol fisik BOOT (GPIO 0): klik singkat = Auto/Siaga, tahan 1.8s = Kalibrasi 4 detik
bool bootPrevPressed = false;
bool bootLongHandled = false;
unsigned long bootPressedAt = 0;
unsigned long bootAutoStartAt = 0;

// --- Helper parsing field JSON datar (tanpa library eksternal) ---
String extractJsonString(const String &body, const char *key) {
  String pattern = String("\"") + key + "\"";
  int k = body.indexOf(pattern);
  if (k < 0) return "";
  int colon = body.indexOf(':', k + pattern.length());
  if (colon < 0) return "";
  int q1 = body.indexOf('"', colon + 1);
  if (q1 < 0) return "";
  int q2 = body.indexOf('"', q1 + 1);
  if (q2 < 0) return "";
  return body.substring(q1 + 1, q2);
}

bool extractJsonFloat(const String &body, const char *key, float &outVal) {
  String pattern = String("\"") + key + "\"";
  int k = body.indexOf(pattern);
  if (k < 0) return false;
  int colon = body.indexOf(':', k + pattern.length());
  if (colon < 0) return false;
  int start = colon + 1;
  while (start < (int)body.length() && (body[start] == ' ' || body[start] == '\t'))
    start++;
  int end = start;
  while (end < (int)body.length() &&
         (isDigit(body[end]) || body[end] == '-' || body[end] == '.')) {
    end++;
  }
  if (end <= start) return false;
  outVal = body.substring(start, end).toFloat();
  return true;
}

bool extractJsonBool(const String &body, const char *key, bool &outVal) {
  String pattern = String("\"") + key + "\"";
  int k = body.indexOf(pattern);
  if (k < 0) return false;
  int colon = body.indexOf(':', k + pattern.length());
  if (colon < 0) return false;
  String tail = body.substring(colon + 1);
  tail.trim();
  if (tail.startsWith("true")) { outVal = true; return true; }
  if (tail.startsWith("false")) { outVal = false; return true; }
  return false;
}

const char *modeToStr(RobotMode m) {
  switch (m) {
  case MODE_AUTO: return "AUTO";
  case MODE_MANUAL: return "MANUAL";
  default: return "IDLE";
  }
}

void sendCorsHeaders() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
  server.sendHeader("Access-Control-Allow-Private-Network", "true");
  server.sendHeader("Connection", "close");
}

void handleOptions() {
  sendCorsHeaders();
  server.send(204);
}

void handleRoot() {
  server.send_P(200, "text/html; charset=utf-8", DASHBOARD_HTML);
}

String buildStatusJson(const char *devName) {
  String json;
  json.reserve(1024);
  json += "{";
  json += "\"device\":\"" + String(devName) + "\",";
  json += "\"staIp\":\"" + (WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : String("")) + "\",";
  json += "\"isSimulator\":false,";
  json += "\"mode\":\"" + String(modeToStr(currentMode)) + "\",";
  json += "\"state\":\"" + robotState + "\",";
  json += "\"lineSensors\":[" + String(sensors.lineAt(0)) + "," +
          String(sensors.lineAt(1)) + "," + String(sensors.lineAt(2)) + "," +
          String(sensors.lineAt(3)) + "," + String(sensors.lineAt(4)) + "],";
  json += "\"lineRaw\":[" + String(sensors.lineRawAt(0)) + "," +
          String(sensors.lineRawAt(1)) + "," + String(sensors.lineRawAt(2)) + "," +
          String(sensors.lineRawAt(3)) + "," + String(sensors.lineRawAt(4)) + "],";
  json += "\"lineEnabled\":" + String(sensors.lineEnabled() ? "true" : "false") + ",";
  json += "\"lineActiveLow\":" + String(sensors.lineActiveLow() ? "true" : "false") + ",";
  json += "\"lineSensitivity\":" + String(sensors.sensitivityPct()) + ",";
  json += "\"lineThreshold\":" + String(sensors.activeThreshold()) + ",";
  json += "\"lineCalibrating\":" + String(sensors.isCalibrating() ? "true" : "false") + ",";
  json += "\"lineMask\":[" + String(sensors.lineMaskAt(0)) + "," +
          String(sensors.lineMaskAt(1)) + "," + String(sensors.lineMaskAt(2)) + "," +
          String(sensors.lineMaskAt(3)) + "," + String(sensors.lineMaskAt(4)) + "],";
  json += "\"lineDetected\":" + String(sensors.lineDetected() ? "true" : "false") + ",";
  json += "\"lineError\":" + String(sensors.lineError(), 2) + ",";
  json += "\"flameDetected\":" + String(sensors.flameDetected() ? "true" : "false") + ",";
  json += "\"flameRaw\":" + String(sensors.flameRaw()) + ",";
  json += "\"fanOn\":" + String(sensors.fanOn() ? "true" : "false") + ",";
  json += "\"fanPwm\":" + String(sensors.fanPwmPct()) + ",";
  json += "\"leftPwm\":" + String(motors.leftPwm()) + ",";
  json += "\"rightPwm\":" + String(motors.rightPwm()) + ",";
  json += "\"baseSpeed\":" + String(baseSpeed) + ",";
  json += "\"pid\":{\"kp\":" + String(kp, 2) + ",\"ki\":" + String(ki, 2) +
          ",\"kd\":" + String(kd, 2) + "},";
  json += "\"uptimeMs\":" + String(millis());
  json += "}";
  return json;
}

void handleStatus() {
  sendCorsHeaders();
  server.send(200, "application/json", buildStatusJson("ESP32-WROOM-32"));
}

// --- Transisi Mode Terpadu ---
void startAutoMode() {
  resetLineLogic();
  extinguishing = false;
  currentMode = MODE_AUTO;
  robotState = "MENGIKUTI GARIS";
}

void startManualMode() {
  resetLineLogic();
  extinguishing = false;
  currentMode = MODE_MANUAL;
  manualCmd = "STOP";
  motors.stop();
  robotState = "KONTROL MANUAL";
}

void startIdleMode(const char *stateLabel = "SIAGA", bool useBrake = true) {
  resetLineLogic();
  extinguishing = false;
  manualCmd = "STOP";
  currentMode = MODE_IDLE;
  if (useBrake)
    motors.brake();
  else
    motors.stop();
  sensors.setFan(false, 0);
  robotState = stateLabel;
}

void processSerialCommand(String line) {
  line.trim();
  if (!line.startsWith("CMD:")) return;

  if (line == "CMD:ESTOP") {
    startIdleMode("DARURAT BERHENTI", true);
  } else if (line.startsWith("CMD:MODE:")) {
    String m = line.substring(9);
    m.toUpperCase();
    if (m == "AUTO") startAutoMode();
    else if (m == "MANUAL") startManualMode();
    else startIdleMode("SIAGA", false);
  } else if (line.startsWith("CMD:DRIVE:")) {
    if (currentMode == MODE_AUTO) return;
    String rest = line.substring(10);
    int sep = rest.indexOf(':');
    String cmd = (sep >= 0) ? rest.substring(0, sep) : rest;
    cmd.toUpperCase();
    if (sep >= 0) {
      manualSpeed = constrain(rest.substring(sep + 1).toInt(), 40, 255);
    }
    currentMode = MODE_MANUAL;
    manualCmd = cmd.length() ? cmd : "STOP";
    lastManualCmdAt = millis();
  } else if (line.startsWith("CMD:FAN:")) {
    String rest = line.substring(8);
    int sep = rest.indexOf(':');
    bool on = (rest.substring(0, sep).toInt() != 0);
    if (sep >= 0) {
      fanTargetPwm = constrain(rest.substring(sep + 1).toInt(), 0, 100);
    }
    sensors.setFan(on, on ? fanTargetPwm : 0);
  } else if (line.startsWith("CMD:PID:")) {
    String rest = line.substring(8);
    int p1 = rest.indexOf(':');
    int p2 = rest.indexOf(':', p1 + 1);
    int p3 = rest.indexOf(':', p2 + 1);
    if (p1 > 0 && p2 > p1 && p3 > p2) {
      kp = constrain(rest.substring(0, p1).toFloat(), 0.0f, 200.0f);
      ki = constrain(rest.substring(p1 + 1, p2).toFloat(), 0.0f, 50.0f);
      kd = constrain(rest.substring(p2 + 1, p3).toFloat(), 0.0f, 200.0f);
      baseSpeed = constrain(rest.substring(p3 + 1).toInt(), 40, 255);
      pidIntegral = 0.0f;
      savePidToFlash();
    }
  }

  Serial.println(buildStatusJson("ESP32-WROOM-32 (USB)"));
}

void pollUsbSerial() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (serialRxBuf.length() > 0) {
        processSerialCommand(serialRxBuf);
        serialRxBuf = "";
      }
    } else if (serialRxBuf.length() < 96) {
      serialRxBuf += c;
    }
  }
}

void handleMode() {
  sendCorsHeaders();
  String body = server.arg("plain");
  String m = extractJsonString(body, "mode");
  m.toUpperCase();

  if (m == "AUTO") startAutoMode();
  else if (m == "MANUAL") startManualMode();
  else startIdleMode("SIAGA", false);
  handleStatus();
}

void runManualControl();

void handleControl() {
  sendCorsHeaders();
  if (currentMode == MODE_AUTO) {
    handleStatus();
    return;
  }
  String body = server.arg("plain");
  String cmd = server.hasArg("cmd") ? server.arg("cmd") : extractJsonString(body, "cmd");
  cmd.toUpperCase();

  float spd = (float)manualSpeed;
  if (server.hasArg("speed")) {
    manualSpeed = constrain(server.arg("speed").toInt(), 40, 255);
  } else if (extractJsonFloat(body, "speed", spd)) {
    manualSpeed = constrain((int)spd, 40, 255);
  }

  if (currentMode != MODE_MANUAL) {
    currentMode = MODE_MANUAL;
  }

  manualCmd = cmd.length() ? cmd : "STOP";
  lastManualCmdAt = millis();

  runManualControl();
  handleStatus();
}

void handleFan() {
  sendCorsHeaders();
  String body = server.arg("plain");
  bool on = sensors.fanOn();
  float pwmF = (float)fanTargetPwm;
  extractJsonBool(body, "on", on);
  if (extractJsonFloat(body, "pwm", pwmF)) {
    fanTargetPwm = constrain((int)pwmF, 0, 100);
  }
  sensors.setFan(on, fanTargetPwm);
  handleStatus();
}

void handlePid() {
  sendCorsHeaders();
  String body = server.arg("plain");
  float v = 0.0f;
  if (extractJsonFloat(body, "kp", v)) kp = constrain(v, 0.0f, 200.0f);
  if (extractJsonFloat(body, "ki", v)) ki = constrain(v, 0.0f, 50.0f);
  if (extractJsonFloat(body, "kd", v)) kd = constrain(v, 0.0f, 200.0f);
  if (extractJsonFloat(body, "baseSpeed", v)) baseSpeed = constrain((int)v, 40, 255);
  pidIntegral = 0.0f;
  savePidToFlash();
  handleStatus();
}

void handleLineConfig() {
  sendCorsHeaders();
  String body = server.arg("plain");
  bool enabled = sensors.lineEnabled();
  bool activeLow = sensors.lineActiveLow();
  float sensF = (float)sensors.sensitivityPct();
  float thrF = -1.0f;
  uint8_t mask[LINE_SENSOR_COUNT];
  for (int i = 0; i < LINE_SENSOR_COUNT; i++)
    mask[i] = sensors.lineMaskAt(i);

  extractJsonBool(body, "enabled", enabled);
  extractJsonBool(body, "activeLow", activeLow);
  extractJsonFloat(body, "sensitivity", sensF);
  bool hasThr = extractJsonFloat(body, "threshold", thrF);

  int mIdx = body.indexOf("\"mask\"");
  if (mIdx >= 0) {
    int lb = body.indexOf('[', mIdx);
    int rb = body.indexOf(']', lb);
    if (lb >= 0 && rb > lb) {
      String arrStr = body.substring(lb + 1, rb);
      int pos = 0;
      for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
        int comma = arrStr.indexOf(',', pos);
        String tok = (comma >= 0) ? arrStr.substring(pos, comma) : arrStr.substring(pos);
        tok.trim();
        if (tok.length() > 0) mask[i] = (tok.toInt() != 0) ? 1 : 0;
        if (comma < 0) break;
        pos = comma + 1;
      }
    }
  }

  sensors.setLineConfig(enabled, activeLow, mask, (int)sensF, hasThr ? (int)thrF : -1);
  saveLineConfigToFlash();
  handleStatus();
}

void handleLineCalibrate() {
  sendCorsHeaders();
  startIdleMode("KALIBRASI GARIS", true);
  sensors.startCalibration(4000);
  handleStatus();
}

void handleEstop() {
  sendCorsHeaders();
  startIdleMode("DARURAT BERHENTI", true);
  handleStatus();
}

int onCount() {
  int n = 0;
  for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
    if (sensors.lineAt(i)) n++;
  }
  return n;
}

void startPivot(int dir, PivotKind kind) {
  motors.brake(); // Buang momentum maju sebelum pivot agar tidak bablas lewat titik tikungan
  pivotDir = dir;
  pivotKind = kind;
  pivotFlipped = false;
  steerFiltered = 0.0f;
  enterState(LS_PIVOT);
}

void runLineLogic() {
  unsigned long now = millis();
  int n = onCount();
  bool L = sensors.lineAt(0);
  bool R = sensors.lineAt(4);
  bool C = sensors.lineAt(2);
  if (L || R) lastOuterAt = now;

  switch (lineState) {
  case LS_FOLLOW: {
    // 1) Garis hilang: bedakan tikungan tajam (tepi baru aktif <130ms) vs garis putus (hilang dari tengah)
    if (n == 0) {
      if (lastOuterAt > 0 && (now - lastOuterAt < LOST_CORNER_WINDOW_MS)) {
        startPivot(sensors.lastLineDir() >= 0 ? 1 : -1, PK_NORMAL);
      } else {
        enterState(LS_GAP);
      }
      return;
    }

    // 2) Deteksi Sudut Lancip (pola V terpisah: misal [1,0,1,0,0] atau [0,0,1,0,1])
    int acuteDir = sensors.acuteTurnDir();
    if ((long)(now - ignoreEventsUntil) >= 0 && acuteDir != 0) {
      cornerL = (acuteDir < 0);
      cornerR = (acuteDir > 0);
      advanceStraightChecked = false;
      advanceStraightFound = false;
      advanceForAcute = true;
      acuteHintDir = acuteDir;
      enterState(LS_ADVANCE);
      return;
    }

    // 3) Sudut Siku 90 deg / persimpangan T / + (minimal 3 sensor aktif & ada tepi L/R)
    if ((long)(now - ignoreEventsUntil) >= 0 && n >= 3 && (L || R)) {
      cornerL = L;
      cornerR = R;
      advanceStraightChecked = false;
      advanceStraightFound = false;
      advanceForAcute = false;
      acuteHintDir = 0;
      enterState(LS_ADVANCE);
      return;
    }

    // 4) PID Kontinu Analog untuk Lurus, Lintasan Melengkung (Arc), dan Sudut Tumpul (120-150 deg)
    float error = sensors.lineError();
    float absErr = fabsf(error);
    pidIntegral = constrain(pidIntegral + error, -100.0f, 100.0f);
    float derivative = error - pidLastError;
    pidLastError = error;

    float rawCorr = (kp * error) + (ki * pidIntegral) + (kd * derivative);

    // Sudut Tumpul (|error| >= 2.15, misal belokan 30-60 deg): perkuat koreksi diferensial tanpa pivot kaku
    bool isObtuse = (absErr >= OBTUSE_ERR_THRESH);
    bool isCurve = (!isObtuse && absErr >= 0.65f);
    if (isObtuse) {
      rawCorr *= OBTUSE_TURN_BOOST;
    }

    rawCorr = constrain(rawCorr, -220.0f, 220.0f);
    // Filter kemudi halus di lintasan melengkung (anti-zigzag), langsung responsif di sudut tumpul
    if (isCurve) {
      steerFiltered += CURVE_STEER_ALPHA * (rawCorr - steerFiltered);
    } else {
      steerFiltered = rawCorr;
    }

    // Makin jauh dari tengah, kecepatan turun otomatis agar stabil di kurva & sudut tumpul
    int spd = baseSpeed - (int)(absErr * SPEED_DROP_PER_ERR);
    spd = max(spd, MIN_FOLLOW_SPEED);

    // Boost lurus hanya setelah benar-benar lurus stabil > 250 ms
    bool pureCenter = C && !L && !sensors.lineAt(1) && !sensors.lineAt(3) && !R && absErr < 0.35f;
    if (pureCenter) {
      if (straightSince == 0) straightSince = now;
      if (now - straightSince > 250) spd = min(baseSpeed + 25, 220);
    } else {
      straightSince = 0;
    }

    int leftOut = constrain(spd + (int)steerFiltered, -255, 255);
    int rightOut = constrain(spd - (int)steerFiltered, -255, 255);

    // Di lintasan melengkung halus (bukan sudut tumpul), jaga roda dalam tidak mendadak mundur agar tetap mengalir mulus
    if (isCurve) {
      if (leftOut < 0) leftOut = 0;
      if (rightOut < 0) rightOut = 0;
    }

    motors.drive(leftOut, rightOut);
    if (isObtuse) {
      robotState = (error > 0) ? "SUDUT TUMPUL KANAN" : "SUDUT TUMPUL KIRI";
    } else if (isCurve) {
      robotState = (error > 0) ? "MELENGKUNG KANAN" : "MELENGKUNG KIRI";
    } else {
      robotState = "MENGIKUTI GARIS";
    }
    return;
  }

  case LS_ADVANCE: {
    unsigned long el = now - lsSince;
    motors.drive(ADVANCE_SPEED, ADVANCE_SPEED);
    robotState = advanceForAcute ? "MAJU KE SUDUT LANCIP" : "MAJU KE TITIK TIKUNG";

    // Rekam sisi persimpangan selama sensor masih melewati pita garis 2cm (0..ADVANCE_CHECK_MS)
    if (el < ADVANCE_CHECK_MS) {
      if (L) cornerL = true;
      if (R) cornerR = true;
    }

    // Khusus lengan sensor panjang (20cm): cek garis lanjut lurus tepat setelah melewati garis 2cm (~125ms)!
    if (!advanceForAcute && !advanceStraightChecked && el >= ADVANCE_CHECK_MS) {
      advanceStraightChecked = true;
      advanceStraightFound = (C || sensors.lineAt(1) || sensors.lineAt(3));
      // Jika Left-Hand Rule memilih LURUS (tidak ada cabang kiri & ada garis lurus), langsung lanjut FOLLOW tanpa maju buta 450ms!
      if (LEFT_HAND_RULE && !cornerL && advanceStraightFound) {
        ignoreEventsUntil = now + 260;
        pidLastError = sensors.lineError();
        enterState(LS_FOLLOW);
        return;
      }
      if (!LEFT_HAND_RULE && advanceStraightFound) {
        ignoreEventsUntil = now + 260;
        pidLastError = sensors.lineError();
        enterState(LS_FOLLOW);
        return;
      }
    }

    unsigned long advTarget = advanceForAcute ? ACUTE_ADVANCE_MS : ADVANCE_MS;
    if (el >= advTarget) {
      if (advanceForAcute) {
        int dir = (acuteHintDir != 0) ? acuteHintDir : (cornerL ? -1 : 1);
        advanceForAcute = false;
        acuteHintDir = 0;
        startPivot(dir, PK_ACUTE);
        return;
      }

      if (LEFT_HAND_RULE) {
        // Left-Hand Rule: KIRI > LURUS > KANAN > PUTAR BALIK 180
        if (cornerL) {
          startPivot(-1, PK_NORMAL);
        } else if (advanceStraightFound) {
          ignoreEventsUntil = now + 260;
          pidLastError = sensors.lineError();
          enterState(LS_FOLLOW);
        } else if (cornerR) {
          startPivot(1, PK_NORMAL);
        } else {
          startPivot(UTURN_DIR, PK_UTURN);
        }
      } else {
        int dir = (cornerL && !cornerR) ? -1 : ((cornerR && !cornerL) ? 1 : JUNCTION_DEFAULT_DIR);
        startPivot(dir, PK_NORMAL);
      }
    }
    return;
  }

  case LS_PIVOT: {
    unsigned long el = now - lsSince;
    // Rem singkat 35ms di awal pivot agar roda kuning tidak selip di lantai keramik
    if (el < PIVOT_BRAKE_MS) {
      motors.brake();
      robotState = "REM SEBELUM BELOK";
      return;
    }

    unsigned long spinEl = el - PIVOT_BRAKE_MS;
    int spd = (pivotKind == PK_ACUTE) ? ACUTE_PIVOT_SPEED : PIVOT_SPEED;
    if (pivotDir > 0) motors.drive(spd, -spd);
    else motors.drive(-spd, spd);

    if (pivotKind == PK_UTURN) {
      robotState = "PUTAR BALIK 180";
    } else if (pivotKind == PK_ACUTE) {
      robotState = (pivotDir > 0) ? "SUDUT LANCIP KANAN" : "SUDUT LANCIP KIRI";
    } else {
      robotState = (pivotDir > 0) ? "BELOK KANAN" : "BELOK KIRI";
    }

    unsigned long minMs = (pivotKind == PK_UTURN) ? PIVOT_UTURN_MIN_MS
                        : (pivotKind == PK_ACUTE) ? PIVOT_ACUTE_MIN_MS
                                                  : PIVOT_MIN_MS;
    if (spinEl >= minMs && C) { // Closed-loop: sensor tengah S3 kena garis baru -> selesai!
      motors.brake();
      pidIntegral = 0.0f;
      pidLastError = sensors.lineError();
      steerFiltered = 0.0f;
      ignoreEventsUntil = now + 220;
      straightSince = 0;
      enterState(LS_FOLLOW);
      return;
    }

    unsigned long limit = pivotFlipped ? PIVOT_TIMEOUT_MS * 2UL : PIVOT_TIMEOUT_MS;
    if (spinEl >= limit) {
      if (!pivotFlipped) { // Sapu sisi sebaliknya sekali saja
        motors.brake();
        pivotFlipped = true;
        pivotDir = -pivotDir;
        lsSince = now;
      } else { // Menyerah aman: berhenti, tidak muter selamanya
        startIdleMode("GARIS TIDAK DITEMUKAN", true);
      }
    }
    return;
  }

  case LS_GAP: {
    if (n > 0) { // Garis ketemu lagi setelah gap!
      pidIntegral = 0.0f;
      pidLastError = sensors.lineError();
      steerFiltered = 0.0f;
      straightSince = 0;
      enterState(LS_FOLLOW);
      return;
    }
    motors.drive(GAP_SPEED, GAP_SPEED);
    robotState = "GARIS PUTUS: MAJU LURUS";
    if (now - lsSince >= GAP_MAX_MS) { // Lewat batas gap -> jalan buntu -> putar balik 180
      startPivot(UTURN_DIR, PK_UTURN);
    }
    return;
  }
  }
}

void runAutoControl() {
  unsigned long now = millis();

  // Prioritas utama: deteksi api stabil (>=100ms) -> rem motor & aktifkan kipas MOSFET (GPIO 25)
  if (sensors.flameDetected()) {
    if (flameSeenSince == 0) flameSeenSince = now;
    if (extinguishing || (now - flameSeenSince >= FLAME_DEBOUNCE_MS)) {
      extinguishing = true;
      flameClearedAt = 0;
      motors.brake();
      sensors.setFan(true, fanTargetPwm > 0 ? fanTargetPwm : FAN_AUTO_PWM_PCT);
      robotState = "MEMADAMKAN API";
      return;
    }
  } else {
    flameSeenSince = 0;
  }

  if (extinguishing) {
    if (flameClearedAt == 0) flameClearedAt = now;
    motors.brake();
    if (now - flameClearedAt < FAN_COOLDOWN_MS) {
      robotState = "PENDINGINAN KIPAS";
      return;
    }
    extinguishing = false;
    sensors.setFan(false, 0);
    if (STOP_AFTER_FIRE_DONE) {
      // Misi selesai: berhenti total sampai user mulai ulang (tombol BOOT / dashboard)
      startIdleMode("API PADAM - SELESAI", true);
      return;
    }
    resetLineLogic();
  }

  if (!sensors.lineEnabled()) {
    motors.stop();
    robotState = "SENSOR GARIS MATI";
    return;
  }

  runLineLogic();
}

void runManualControl() {
  if (manualCmd != "STOP" && (millis() - lastManualCmdAt > MANUAL_WATCHDOG_MS)) {
    manualCmd = "STOP";
  }

  int spd = manualSpeed;
  int turnSpd = (int)(spd * 0.75f);

  if (manualCmd == "FORWARD") {
    motors.drive(spd, spd);
    robotState = "MANUAL: MAJU";
  } else if (manualCmd == "BACKWARD") {
    motors.drive(-spd, -spd);
    robotState = "MANUAL: MUNDUR";
  } else if (manualCmd == "LEFT") {
    motors.drive(-turnSpd, turnSpd);
    robotState = "MANUAL: BELOK KIRI";
  } else if (manualCmd == "RIGHT") {
    motors.drive(turnSpd, -turnSpd);
    robotState = "MANUAL: BELOK KANAN";
  } else {
    motors.brake();
    robotState = "KONTROL MANUAL";
  }
}

void handleWsMessage(const String &body) {
  String type = extractJsonString(body, "type");
  type.toUpperCase();

  if (type == "PING") {
    float tVal = 0;
    extractJsonFloat(body, "t", tVal);
    wsServer.sendText("{\"type\":\"PONG\",\"t\":" + String((unsigned long)tVal) + "}");
    return;
  }

  if (type == "DRIVE") {
    if (currentMode == MODE_AUTO) {
      wsServer.sendText(buildStatusJson("ESP32-WROOM-32 WS"));
      return;
    }
    String cmd = extractJsonString(body, "cmd");
    cmd.toUpperCase();
    float spdF = (float)manualSpeed;
    if (extractJsonFloat(body, "speed", spdF)) {
      manualSpeed = constrain((int)spdF, 40, 255);
    }
    if (cmd.length() > 0) {
      currentMode = MODE_MANUAL;
      extinguishing = false;
      manualCmd = cmd;
      lastManualCmdAt = millis();
      if (cmd == "STOP") motors.brake();
    }
    wsServer.sendText(buildStatusJson("ESP32-WROOM-32 WS"));
    return;
  }

  if (type == "MODE") {
    String m = extractJsonString(body, "mode");
    m.toUpperCase();
    if (m == "AUTO") startAutoMode();
    else if (m == "MANUAL") startManualMode();
    else startIdleMode("SIAGA", false);
    wsServer.sendText(buildStatusJson("ESP32-WROOM-32 WS"));
    return;
  }

  if (type == "FAN") {
    bool on = sensors.fanOn();
    float pwmF = (float)fanTargetPwm;
    extractJsonBool(body, "on", on);
    if (extractJsonFloat(body, "pwm", pwmF)) {
      fanTargetPwm = constrain((int)pwmF, 0, 100);
    }
    sensors.setFan(on, fanTargetPwm);
    wsServer.sendText(buildStatusJson("ESP32-WROOM-32 WS"));
    return;
  }

  if (type == "PID") {
    float v = 0;
    if (extractJsonFloat(body, "kp", v)) kp = constrain(v, 0.0f, 200.0f);
    if (extractJsonFloat(body, "ki", v)) ki = constrain(v, 0.0f, 50.0f);
    if (extractJsonFloat(body, "kd", v)) kd = constrain(v, 0.0f, 200.0f);
    if (extractJsonFloat(body, "baseSpeed", v)) baseSpeed = constrain((int)v, 40, 255);
    pidIntegral = 0.0f;
    savePidToFlash();
    wsServer.sendText(buildStatusJson("ESP32-WROOM-32 WS"));
    return;
  }

  if (type == "LINE") {
    bool enabled = sensors.lineEnabled();
    bool activeLow = sensors.lineActiveLow();
    float sensF = (float)sensors.sensitivityPct();
    float thrF = -1.0f;
    uint8_t mask[LINE_SENSOR_COUNT];
    for (int i = 0; i < LINE_SENSOR_COUNT; i++)
      mask[i] = sensors.lineMaskAt(i);
    extractJsonBool(body, "enabled", enabled);
    extractJsonBool(body, "activeLow", activeLow);
    extractJsonFloat(body, "sensitivity", sensF);
    bool hasThr = extractJsonFloat(body, "threshold", thrF);

    int mIdx = body.indexOf("\"mask\"");
    if (mIdx >= 0) {
      int lb = body.indexOf('[', mIdx);
      int rb = body.indexOf(']', lb);
      if (lb >= 0 && rb > lb) {
        String arrStr = body.substring(lb + 1, rb);
        int pos = 0;
        for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
          int comma = arrStr.indexOf(',', pos);
          String tok = (comma >= 0) ? arrStr.substring(pos, comma) : arrStr.substring(pos);
          tok.trim();
          if (tok.length() > 0) mask[i] = (tok.toInt() != 0) ? 1 : 0;
          if (comma < 0) break;
          pos = comma + 1;
        }
      }
    }
    sensors.setLineConfig(enabled, activeLow, mask, (int)sensF, hasThr ? (int)thrF : -1);
    saveLineConfigToFlash();
    wsServer.sendText(buildStatusJson("ESP32-WROOM-32 WS"));
    return;
  }

  if (type == "CAL") {
    startIdleMode("KALIBRASI GARIS", true);
    sensors.startCalibration(4000);
    wsServer.sendText(buildStatusJson("ESP32-WROOM-32 WS"));
    return;
  }

  if (type == "ESTOP") {
    startIdleMode("DARURAT BERHENTI", true);
    wsServer.sendText(buildStatusJson("ESP32-WROOM-32 WS"));
  }
}

void handleWifiSta() {
  sendCorsHeaders();
  startIdleMode("SIAGA", true);
  String body = server.arg("plain");
  String ssid = extractJsonString(body, "ssid");
  String pass = extractJsonString(body, "pass");
  ssid.trim();

  prefs.begin(NVS_NS, false);
  prefs.putString("staSsid", ssid);
  prefs.putString("staPass", pass);
  prefs.end();

  if (ssid.length() == 0) {
    WiFi.disconnect(true);
    WiFi.mode(WIFI_AP);
    WiFi.softAPConfig(IPAddress(192, 168, 4, 1), IPAddress(192, 168, 4, 1),
                      IPAddress(255, 255, 255, 0));
    WiFi.softAP(WIFI_AP_SSID, WIFI_AP_PASS, WIFI_AP_CHANNEL, 0, 4);
    esp_wifi_set_bandwidth(WIFI_IF_AP, WIFI_BW20);
    WiFi.setTxPower(WIFI_POWER_15dBm);
    handleStatus();
    return;
  }

  WiFi.mode(WIFI_AP_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(ssid.c_str(), pass.c_str());
  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 7000) {
    delay(100);
  }

  if (WiFi.status() == WL_CONNECTED) {
    MDNS.begin("mobil-elmo");
    Serial.print("Terhubung ke Wi-Fi Router! IP STA: ");
    Serial.println(WiFi.localIP());
  } else {
    WiFi.disconnect(true);
    WiFi.mode(WIFI_AP);
    WiFi.softAPConfig(IPAddress(192, 168, 4, 1), IPAddress(192, 168, 4, 1),
                      IPAddress(255, 255, 255, 0));
    WiFi.softAP(WIFI_AP_SSID, WIFI_AP_PASS, WIFI_AP_CHANNEL, 0, 4);
  }
  WiFi.setTxPower(WIFI_POWER_15dBm);
  handleStatus();
}

void setup() {
  Serial.begin(115200);
  delay(200);

  pinMode(PIN_BOOT_BUTTON, INPUT_PULLUP);
  motors.begin();
  sensors.begin();
  // PENTING: loadPidFromFlash() SETELAH sensors.begin() agar batas kalibrasi Flash tidak tertimpa!
  loadPidFromFlash();

  prefs.begin(NVS_NS, true);
  String savedStaSsid = prefs.getString("staSsid", "");
  String savedStaPass = prefs.getString("staPass", "");
  prefs.end();

  WiFi.persistent(false);
  WiFi.mode(savedStaSsid.length() > 0 ? WIFI_AP_STA : WIFI_AP);
  WiFi.setSleep(false);
  esp_wifi_set_ps(WIFI_PS_NONE);

  WiFi.softAPConfig(IPAddress(192, 168, 4, 1), IPAddress(192, 168, 4, 1),
                    IPAddress(255, 255, 255, 0));
  WiFi.softAP(WIFI_AP_SSID, WIFI_AP_PASS, WIFI_AP_CHANNEL, 0, 4);
  esp_wifi_set_bandwidth(WIFI_IF_AP, WIFI_BW20);
  WiFi.setTxPower(WIFI_POWER_15dBm);

  if (savedStaSsid.length() > 0) {
    Serial.print("Mencoba konek ke Wi-Fi Router: ");
    Serial.println(savedStaSsid);
    WiFi.setAutoReconnect(true);
    WiFi.begin(savedStaSsid.c_str(), savedStaPass.c_str());
    unsigned long t0 = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - t0 < 6000) {
      delay(100);
    }
    if (WiFi.status() == WL_CONNECTED) {
      Serial.print("IP Router (STA): http://");
      Serial.println(WiFi.localIP());
    } else {
      Serial.println("Router tidak terjangkau, kembali ke murni AP.");
      WiFi.disconnect(true);
      WiFi.mode(WIFI_AP);
      WiFi.softAPConfig(IPAddress(192, 168, 4, 1), IPAddress(192, 168, 4, 1),
                        IPAddress(255, 255, 255, 0));
      WiFi.softAP(WIFI_AP_SSID, WIFI_AP_PASS, WIFI_AP_CHANNEL, 0, 4);
      WiFi.setTxPower(WIFI_POWER_15dBm);
    }
  }
  MDNS.begin("mobil-elmo");

  Serial.println();
  Serial.println("=== ESP32-WROOM-32 Line Follower + Pemadam Api + OTA ===");
  Serial.print("Wi-Fi AP  : "); Serial.println(WIFI_AP_SSID);
  Serial.print("Password  : "); Serial.println(WIFI_AP_PASS);
  Serial.print("Dashboard : http://"); Serial.println(WiFi.softAPIP());
  Serial.println("IR (ADC1) : GPIO 32, 33, 34, 35, 36");
  Serial.println("TB6612    : PWMA=18 AIN1=16 AIN2=17 BIN1=21 BIN2=22 PWMB=19 (STBY=3V3)");
  Serial.println("Flame/Fan : Flame=GPIO27, Fan MOSFET=GPIO25");

  server.on("/", HTTP_GET, handleRoot);
  server.on("/api/status", HTTP_GET, handleStatus);
  server.on("/api/mode", HTTP_POST, handleMode);
  server.on("/api/control", HTTP_POST, handleControl);
  server.on("/api/fan", HTTP_POST, handleFan);
  server.on("/api/pid", HTTP_POST, handlePid);
  server.on("/api/line-config", HTTP_POST, handleLineConfig);
  server.on("/api/line-calibrate", HTTP_POST, handleLineCalibrate);
  server.on("/api/wifi-sta", HTTP_POST, handleWifiSta);
  server.on("/api/estop", HTTP_POST, handleEstop);

  server.on("/api/mode", HTTP_OPTIONS, handleOptions);
  server.on("/api/control", HTTP_OPTIONS, handleOptions);
  server.on("/api/fan", HTTP_OPTIONS, handleOptions);
  server.on("/api/pid", HTTP_OPTIONS, handleOptions);
  server.on("/api/line-config", HTTP_OPTIONS, handleOptions);
  server.on("/api/line-calibrate", HTTP_OPTIONS, handleOptions);
  server.on("/api/wifi-sta", HTTP_OPTIONS, handleOptions);
  server.on("/api/estop", HTTP_OPTIONS, handleOptions);
  server.on("/api/ota", HTTP_OPTIONS, handleOptions);

  // Halaman Web OTA bawaan ESP32 (http://192.168.4.1/update)
  server.on("/update", HTTP_GET, []() {
    server.send(
        200, "text/html; charset=utf-8",
        "<!doctype html><html lang='id'><head><meta charset='utf-8'><meta "
        "name='viewport' content='width=device-width,initial-scale=1'>"
        "<title>OTA Mobil Elmo (ESP32-WROOM-32)</title>"
        "<style>body{font-family:system-ui;background:#0b0c0e;color:#f4f6f8;"
        "display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0}"
        "form{background:#16181c;border:1px solid #262a31;border-radius:18px;padding:24px;width:320px}"
        "h1{font-size:18px;margin:0 0 6px}p{font-size:12px;color:#8b929e;margin:0 0 12px}"
        "input[type=file]{width:100%;margin:12px 0;color:#8b929e}"
        "button{width:100%;padding:10px;border:0;border-radius:10px;background:#c8f135;"
        "color:#0b0c0e;font-weight:700;cursor:pointer}</style></head>"
        "<body><form method='POST' action='/api/ota' enctype='multipart/form-data'>"
        "<h1>Update Firmware Mobil Elmo</h1><p>Board: ESP32-WROOM-32</p>"
        "<input type='file' name='firmware' accept='.bin' required>"
        "<button type='submit'>Upload Firmware (.bin)</button></form></body></html>");
  });

  // Endpoint Web OTA (POST /api/ota) untuk Next.js /ota, /update, & npm run upload:esp32:wifi
  server.on(
      "/api/ota", HTTP_POST,
      []() {
        sendCorsHeaders();
        bool ok = !Update.hasError();
        server.send(
            ok ? 200 : 500, "application/json",
            ok ? "{\"ok\":true,\"message\":\"Firmware ESP32-WROOM-32 berhasil di-upload. Restarting...\"}"
               : "{\"ok\":false,\"message\":\"Gagal menulis firmware OTA.\"}");
        if (ok) {
          delay(500);
          ESP.restart();
        }
      },
      []() {
        HTTPUpload &upload = server.upload();
        if (upload.status == UPLOAD_FILE_START) {
          startIdleMode("UPDATE OTA", true);
          Serial.printf("Web OTA Start: %s\n", upload.filename.c_str());
          if (!Update.begin(UPDATE_SIZE_UNKNOWN)) {
            Update.printError(Serial);
          }
        } else if (upload.status == UPLOAD_FILE_WRITE) {
          if (Update.write(upload.buf, upload.currentSize) != upload.currentSize) {
            Update.printError(Serial);
          }
        } else if (upload.status == UPLOAD_FILE_END) {
          if (Update.end(true)) {
            Serial.printf("Web OTA Sukses: %u bytes\n", upload.totalSize);
          } else {
            Update.printError(Serial);
          }
        }
      });

  server.begin();
  wsServer.onMessage(handleWsMessage);
  wsServer.begin();
  Serial.println("WebSocket : ws://" + WiFi.softAPIP().toString() + ":81");

  // Wi-Fi ArduinoOTA (aktif saat MODE_IDLE)
  ArduinoOTA.setHostname("Mobil-Elmo-ESP32");
  ArduinoOTA.setPassword("12345678");
  ArduinoOTA.onStart([]() {
    startIdleMode("UPDATE OTA", true);
    Serial.println("Memulai update firmware via Wi-Fi (ArduinoOTA)...");
  });
  ArduinoOTA.onEnd([]() {
    Serial.println("\nOTA selesai! Restart ESP32-WROOM-32...");
  });
  ArduinoOTA.begin();

  lastControlTick = millis();
}

void pollBootButton() {
  unsigned long now = millis();

  if (bootAutoStartAt > 0 && (long)(now - bootAutoStartAt) >= 0) {
    bootAutoStartAt = 0;
    startAutoMode();
    Serial.println("[BOOT] Mode AUTO aktif!");
  }

  bool pressed = (digitalRead(PIN_BOOT_BUTTON) == LOW);
  if (pressed && !bootPrevPressed) {
    bootPressedAt = now;
    bootLongHandled = false;
  } else if (pressed && bootPrevPressed && !bootLongHandled) {
    if (now - bootPressedAt >= BOOT_LONG_PRESS_MS) {
      bootLongHandled = true;
      bootAutoStartAt = 0;
      startIdleMode("KALIBRASI GARIS", true);
      sensors.startCalibration(4000);
      Serial.println("[BOOT] Kalibrasi 4 detik dimulai!");
    }
  } else if (!pressed && bootPrevPressed) {
    if (!bootLongHandled && (now - bootPressedAt >= 40)) {
      if (currentMode == MODE_AUTO || bootAutoStartAt > 0) {
        bootAutoStartAt = 0;
        startIdleMode("SIAGA", true);
        Serial.println("[BOOT] Mode SIAGA.");
      } else {
        bootAutoStartAt = now + BOOT_AUTO_DELAY_MS;
        robotState = "SIAP AUTO...";
        Serial.println("[BOOT] Mulai AUTO dalam 1 detik...");
      }
    }
  }
  bootPrevPressed = pressed;
}

void loop() {
  if (currentMode == MODE_IDLE) {
    ArduinoOTA.handle();
  }
  server.handleClient();
  wsServer.poll();
  pollUsbSerial();
  pollBootButton();

  unsigned long now = millis();
  unsigned long wsInterval = (currentMode == MODE_AUTO) ? 250 : 120;
  if (wsServer.hasClient() && (now - lastWsPushAt >= wsInterval)) {
    lastWsPushAt = now;
    wsServer.sendText(buildStatusJson("ESP32-WROOM-32 WS"));
  }

  if (now - lastControlTick >= 5) { // Loop kontrol 200 Hz (5 ms)
    lastControlTick = now;

    if (sensors.update()) {
      saveLineConfigToFlash();
      robotState = "KALIBRASI SELESAI";
    }

    if (sensors.isCalibrating()) {
      motors.brake();
    } else if (currentMode == MODE_AUTO) {
      runAutoControl();
    } else if (currentMode == MODE_MANUAL) {
      runManualControl();
    } else {
      motors.stop();
    }
  }

  // Matikan telemetri USB Serial saat MODE_AUTO agar tidak memblokir loop PID 200 Hz
  if (currentMode != MODE_AUTO && (now - lastSerialTelemetryAt >= 150)) {
    lastSerialTelemetryAt = now;
    if (Serial) {
      Serial.println(buildStatusJson("ESP32-WROOM-32 (USB)"));
    }
  }

  delay(1);
}
