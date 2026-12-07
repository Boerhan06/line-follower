#pragma once
#include <Arduino.h>
#include "config.h"
#include "motor_tb6612.h"

// ============================================================================
// Sensor Driver khusus ESP32-WROOM-32:
// - 5x IR Analog di ADC1 (GPIO 32, 33, 34, 35, 36).
// - GPIO 34, 35, 36 bersifat input-only (tanpa pull-up internal), jadi memakai
//   pinMode(INPUT) + analogSetPinAttenuation(ADC_11db) (rentang penuh 0..3.3V).
// - 2x ADC oversampling ringan untuk pembacaan stabil tanpa melambatkan loop 200Hz.
// ============================================================================

class RobotSensors {
public:
  void begin() {
    analogReadResolution(12); // 0..4095
    for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
      pinMode(LINE_SENSOR_PINS[i], INPUT);
      analogSetPinAttenuation(LINE_SENSOR_PINS[i], ADC_11db);
      calMin_[i] = 100;
      calMax_[i] = 1200;
    }

    if (!FLAME_USE_ANALOG) {
      // INPUT_PULLUP mencegah deteksi api palsu saat sensor api belum dipasang
      pinMode(PIN_FLAME_SENSOR, FLAME_ACTIVE_LOW ? INPUT_PULLUP : INPUT_PULLDOWN);
    }

    // Pastikan MOSFET gate dimulai dalam keadaan LOW (kipas mati)
    pinMode(PIN_FAN_MOSFET, OUTPUT);
    digitalWrite(PIN_FAN_MOSFET, LOW);
    PWM_ATTACH(PIN_FAN_MOSFET, FAN_PWM_FREQ, FAN_PWM_RES, FAN_PWM_CH);
    setFan(false, 0);
  }

  void startCalibration(unsigned long durationMs = 4000) {
    calibrating_ = true;
    calEndAt_ = millis() + durationMs;
    for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
      calMin_[i] = 4095;
      calMax_[i] = 0;
    }
  }

  // Mengembalikan true tepat 1 kali saat kalibrasi selesai agar .ino menyimpan ke Flash
  bool update() {
    bool justFinishedCal = false;

    // 1. Baca 5 sensor garis IR via ADC1 (bobot terjumlah -4, -2, 0, +2, +4)
    static const float weights[LINE_SENSOR_COUNT] = {-4.0f, -2.0f, 0.0f, 2.0f, 4.0f};
    float sum = 0.0f;
    int activeCount = 0;

    if (calibrating_) {
      for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
        int raw = readAdcAvg2(LINE_SENSOR_PINS[i]);
        lineRaw_[i] = raw;
        if (raw < calMin_[i]) calMin_[i] = raw;
        if (raw > calMax_[i]) calMax_[i] = raw;
        lineState_[i] = 0;
      }
      if ((long)(millis() - calEndAt_) >= 0) {
        calibrating_ = false;
        manualThreshold_ = 0; // Gunakan ambang batas hasil kalibrasi per sensor
        for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
          if (calMax_[i] - calMin_[i] < 180) {
            calMin_[i] = 100;
            calMax_[i] = 1200;
          }
        }
        justFinishedCal = true;
      }
      lineDetected_ = false;
      lineError_ = 0.0f;
      sharpTurnDir_ = 0;
    } else {
      float analogWeightSum = 0.0f;
      float analogStrengthSum = 0.0f;

      for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
        int raw = readAdcAvg2(LINE_SENSOR_PINS[i]);
        lineRaw_[i] = raw;

        if (!lineEnabled_ || !lineMask_[i]) {
          lineState_[i] = 0;
          lineStrength_[i] = 0.0f;
          continue;
        }

        // Hitung ambang batas: manualThreshold jika diset dari dashboard, atau hasil kalibrasi per sensor
        int span = calMax_[i] - calMin_[i];
        int thresh = (manualThreshold_ > 0)
                         ? manualThreshold_
                         : ((span >= 180)
                                ? (calMin_[i] + (span * sensitivityPct_) / 100)
                                : DEFAULT_LINE_THRESH);

        bool onLine = lineActiveLow_ ? (raw < thresh) : (raw > thresh);
        lineState_[i] = onLine ? 1 : 0;

        // Kekuatan analog kontinu (0.0 .. 1.0) agar lintasan melengkung terbaca halus tanpa patah-patah
        float strength = 0.0f;
        if (span >= 180 && manualThreshold_ == 0) {
          float norm = constrain((float)(raw - calMin_[i]) / (float)span, 0.0f, 1.0f);
          strength = lineActiveLow_ ? (1.0f - norm) : norm;
          strength = constrain((strength - 0.15f) / 0.85f, 0.0f, 1.0f);
        } else {
          float denom = max(120.0f, (float)thresh * 0.65f);
          float diff = lineActiveLow_ ? (float)(thresh - raw) : (float)(raw - thresh);
          strength = onLine ? constrain(0.35f + (diff / denom) * 0.65f, 0.35f, 1.0f)
                            : constrain(0.20f + (diff / denom) * 0.20f, 0.0f, 0.20f);
        }
        lineStrength_[i] = strength;
        if (strength > 0.12f) {
          analogWeightSum += weights[i] * strength;
          analogStrengthSum += strength;
        }

        if (onLine) {
          sum += weights[i];
          activeCount++;
        }
      }

      lineDetected_ = (activeCount > 0);
      // Memori arah: S1/S2 -> kiri (-1), S4/S5 -> kanan (+1)
      if (lineEnabled_) {
        bool leftSide = lineState_[0] || lineState_[1];
        bool rightSide = lineState_[3] || lineState_[4];
        if (leftSide && !rightSide) lastLineDir_ = -1;
        else if (rightSide && !leftSide) lastLineDir_ = 1;
      }

      // Deteksi pola sudut patah 90 derajat: 3-4 sensor berturutan di satu sisi aktif
      sharpTurnDir_ = 0;
      // Deteksi pola sudut lancip (V-turn < 90 deg): ada celah putih di antara kaki masuk & kaki keluar!
      // Contoh kiri: [1,0,1,0,0], [1,0,0,1,0], [1,1,0,1,0] | Contoh kanan: [0,0,1,0,1], [0,1,0,0,1], [0,1,0,1,1]
      acuteTurnDir_ = 0;
      if (lineEnabled_) {
        bool leftCorner = lineState_[0] && lineState_[1] && lineState_[2] && !lineState_[4];
        bool rightCorner = lineState_[4] && lineState_[3] && lineState_[2] && !lineState_[0];
        if (leftCorner && !rightCorner) {
          sharpTurnDir_ = -1;
          lastLineDir_ = -1;
        } else if (rightCorner && !leftCorner) {
          sharpTurnDir_ = 1;
          lastLineDir_ = 1;
        }

        bool leftAcute = lineState_[0] && !lineState_[4] &&
                         ((!lineState_[1] && (lineState_[2] || lineState_[3])) ||
                          (lineState_[1] && !lineState_[2] && lineState_[3]));
        bool rightAcute = lineState_[4] && !lineState_[0] &&
                          ((!lineState_[3] && (lineState_[2] || lineState_[1])) ||
                           (lineState_[3] && !lineState_[2] && lineState_[1]));
        if (leftAcute && !rightAcute) {
          acuteTurnDir_ = -1;
          lastLineDir_ = -1;
        } else if (rightAcute && !leftAcute) {
          acuteTurnDir_ = 1;
          lastLineDir_ = 1;
        }
      }

      if (!lineEnabled_) {
        lineError_ = 0.0f;
      } else if (lineDetected_) {
        // Gabungkan centroid analog halus (saat 1-2 sensor aktif di kurva) dengan bobot diskrit (saat siku/tumpul)
        if (activeCount <= 2 && analogStrengthSum > 0.25f) {
          float analogErr = constrain(analogWeightSum / analogStrengthSum, -4.0f, 4.0f);
          lineError_ = (analogErr * 0.65f) + ((sum / activeCount) * 0.35f);
        } else {
          lineError_ = sum;
        }
        lastValidError_ = lineError_;
      } else {
        lineError_ = (lastLineDir_ >= 0) ? 6.0f : -6.0f;
      }
    }

    // 2. Baca sensor api (GPIO 27)
    if (FLAME_USE_ANALOG) {
      flameRaw_ = analogRead(PIN_FLAME_SENSOR);
      flameDetected_ = FLAME_ACTIVE_LOW ? (flameRaw_ < FLAME_ANALOG_THRESH)
                                        : (flameRaw_ > FLAME_ANALOG_THRESH);
    } else {
      int raw = digitalRead(PIN_FLAME_SENSOR);
      flameDetected_ = FLAME_ACTIVE_LOW ? (raw == LOW) : (raw == HIGH);
      flameRaw_ = flameDetected_ ? 4095 : 0;
    }

    return justFinishedCal;
  }

  void setLineConfig(bool enabled, bool activeLow, const uint8_t mask[LINE_SENSOR_COUNT], int sensPct, int manualThresh = -1) {
    lineEnabled_ = enabled;
    lineActiveLow_ = activeLow;
    sensitivityPct_ = constrain(sensPct, 5, 95);
    if (manualThresh >= 0) {
      manualThreshold_ = (manualThresh == 0) ? 0 : constrain(manualThresh, 50, 3950);
    }
    for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
      lineMask_[i] = mask[i] ? 1 : 0;
    }
  }

  void setCalibrationBounds(const int mins[LINE_SENSOR_COUNT], const int maxs[LINE_SENSOR_COUNT]) {
    for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
      if (maxs[i] - mins[i] >= 180) {
        calMin_[i] = constrain(mins[i], 0, 4095);
        calMax_[i] = constrain(maxs[i], 0, 4095);
      }
    }
  }

  void setFan(bool on, int pwmPercent) {
    pwmPercent = constrain(pwmPercent, 0, 100);
    fanOn_ = on && (pwmPercent > 0);
    fanPwmPct_ = fanOn_ ? pwmPercent : 0;
    uint8_t duty = fanOn_ ? map(fanPwmPct_, 0, 100, 0, 255) : 0;
    PWM_WRITE(PIN_FAN_MOSFET, FAN_PWM_CH, duty);
  }

  uint8_t lineAt(int idx) const {
    return (idx >= 0 && idx < LINE_SENSOR_COUNT) ? lineState_[idx] : 0;
  }
  int lineRawAt(int idx) const {
    return (idx >= 0 && idx < LINE_SENSOR_COUNT) ? lineRaw_[idx] : 0;
  }
  int calMinAt(int idx) const {
    return (idx >= 0 && idx < LINE_SENSOR_COUNT) ? calMin_[idx] : 100;
  }
  int calMaxAt(int idx) const {
    return (idx >= 0 && idx < LINE_SENSOR_COUNT) ? calMax_[idx] : 1200;
  }
  uint8_t lineMaskAt(int idx) const {
    return (idx >= 0 && idx < LINE_SENSOR_COUNT) ? lineMask_[idx] : 1;
  }

  bool lineEnabled() const { return lineEnabled_; }
  bool lineActiveLow() const { return lineActiveLow_; }
  bool isCalibrating() const { return calibrating_; }
  int sensitivityPct() const { return sensitivityPct_; }
  int manualThreshold() const { return manualThreshold_; }
  int activeThreshold() const {
    if (manualThreshold_ > 0) return manualThreshold_;
    long sum = 0;
    for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
      int span = calMax_[i] - calMin_[i];
      sum += (span >= 180) ? (calMin_[i] + (span * sensitivityPct_) / 100) : DEFAULT_LINE_THRESH;
    }
    return (int)(sum / LINE_SENSOR_COUNT);
  }
  bool lineDetected() const { return lineDetected_; }
  float lineError() const { return lineError_; }
  int lastLineDir() const { return lastLineDir_; }     // -1 = Kiri, +1 = Kanan
  int sharpTurnDir() const { return sharpTurnDir_; }   // -1 = Siku 90 Kiri, +1 = Siku 90 Kanan, 0 = Normal
  int acuteTurnDir() const { return acuteTurnDir_; }   // -1 = Sudut Lancip Kiri (V), +1 = Sudut Lancip Kanan (V)
  bool flameDetected() const { return flameDetected_; }
  int flameRaw() const { return flameRaw_; }
  bool fanOn() const { return fanOn_; }
  int fanPwmPct() const { return fanPwmPct_; }

private:
  static int readAdcAvg2(uint8_t pin) {
    int a = analogRead(pin);
    int b = analogRead(pin);
    return (a + b) >> 1;
  }

  uint8_t lineState_[LINE_SENSOR_COUNT] = {0, 0, 0, 0, 0};
  int lineRaw_[LINE_SENSOR_COUNT] = {0, 0, 0, 0, 0};
  float lineStrength_[LINE_SENSOR_COUNT] = {0, 0, 0, 0, 0};
  int calMin_[LINE_SENSOR_COUNT] = {100, 100, 100, 100, 100};
  int calMax_[LINE_SENSOR_COUNT] = {1200, 1200, 1200, 1200, 1200};
  uint8_t lineMask_[LINE_SENSOR_COUNT] = {1, 1, 1, 1, 1};
  bool lineEnabled_ = true;
  bool lineActiveLow_ = LINE_ACTIVE_LOW;
  int sensitivityPct_ = 50;
  int manualThreshold_ = DEFAULT_LINE_THRESH;
  bool calibrating_ = false;
  unsigned long calEndAt_ = 0;
  bool lineDetected_ = false;
  float lineError_ = 0.0f;
  float lastValidError_ = 0.0f;
  int lastLineDir_ = 1;
  int sharpTurnDir_ = 0;
  int acuteTurnDir_ = 0;
  bool flameDetected_ = false;
  int flameRaw_ = 0;
  bool fanOn_ = false;
  int fanPwmPct_ = 0;
};
