#pragma once
#include <Arduino.h>
#include "config.h"
#include "motor_tb6612.h"

class RobotSensors {
public:
  void begin() {
    analogReadResolution(12); // 0..4095 (GPIO 1..6 semuanya ADC1, aman bersama Wi-Fi)
    for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
      pinMode(LINE_SENSOR_PINS[i], lineActiveLow_ ? INPUT_PULLUP : INPUT_PULLDOWN);
      calMin_[i] = 400;
      calMax_[i] = 3600;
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

    // 1. Baca 5 sensor garis IR via ADC1 (bobot terjumlah -4, -2, 0, +2, +4 sesuai referensi!)
    // Tanpa dibagi activeCount -> sudut siku 90 derajat ([1,1,1,0,0] / [0,0,1,1,1]) otomatis menghasilkan error +-6!
    static const float weights[LINE_SENSOR_COUNT] = {-4.0f, -2.0f, 0.0f, 2.0f, 4.0f};
    float sum = 0.0f;
    int activeCount = 0;

    if (calibrating_) {
      for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
        int raw = analogRead(LINE_SENSOR_PINS[i]);
        lineRaw_[i] = raw;
        if (raw < calMin_[i]) calMin_[i] = raw;
        if (raw > calMax_[i]) calMax_[i] = raw;
        lineState_[i] = 0;
      }
      if ((long)(millis() - calEndAt_) >= 0) {
        calibrating_ = false;
        manualThreshold_ = 0; // Gunakan ambang batas hasil kalibrasi per sensor
        // Pastikan rentang valid jika ada sensor yang tidak sempat menyentuh garis
        for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
          if (calMax_[i] - calMin_[i] < 250) {
            calMin_[i] = 400;
            calMax_[i] = 3600;
          }
        }
        justFinishedCal = true;
      }
      lineDetected_ = false;
      lineError_ = 0.0f;
    } else {
      for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
        int raw = analogRead(LINE_SENSOR_PINS[i]);
        lineRaw_[i] = raw;

        if (!lineEnabled_ || !lineMask_[i]) {
          lineState_[i] = 0;
          continue;
        }

        // Hitung ambang batas: pakai manualThreshold jika diset dari dashboard, atau hasil kalibrasi per sensor
        int span = calMax_[i] - calMin_[i];
        int thresh = (manualThreshold_ > 0)
                         ? manualThreshold_
                         : ((span >= 250)
                                ? (calMin_[i] + (span * sensitivityPct_) / 100)
                                : ((4095 * sensitivityPct_) / 100));

        bool onLine = lineActiveLow_ ? (raw < thresh) : (raw > thresh);
        lineState_[i] = onLine ? 1 : 0;
        if (onLine) {
          sum += weights[i];
          activeCount++;
        }
      }

      lineDetected_ = (activeCount > 0);
      // Memori arah persis seperti referensi: b1/b2 -> kiri (-1), b4/b5 -> kanan (+1)
      if (lineEnabled_) {
        bool leftSide = lineState_[0] || lineState_[1];
        bool rightSide = lineState_[3] || lineState_[4];
        if (leftSide && !rightSide) lastLineDir_ = -1;
        else if (rightSide && !leftSide) lastLineDir_ = 1;
      }

      // Deteksi pola sudut patah 90 derajat: 3-4 sensor berturutan di satu sisi aktif
      sharpTurnDir_ = 0;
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
      }

      if (!lineEnabled_) {
        lineError_ = 0.0f;
      } else if (lineDetected_) {
        // Error terjumlah (-6 s.d. +6) sesuai referensi kode (tanpa dibagi activeCount)
        lineError_ = sum;
        lastValidError_ = lineError_;
      } else {
        lineError_ = (lastLineDir_ >= 0) ? 6.0f : -6.0f;
      }
    }

    // 2. Baca sensor api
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
      pinMode(LINE_SENSOR_PINS[i], lineActiveLow_ ? INPUT_PULLUP : INPUT_PULLDOWN);
    }
  }

  void setCalibrationBounds(const int mins[LINE_SENSOR_COUNT], const int maxs[LINE_SENSOR_COUNT]) {
    for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
      if (maxs[i] - mins[i] >= 250) {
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
    return (idx >= 0 && idx < LINE_SENSOR_COUNT) ? calMin_[idx] : 400;
  }
  int calMaxAt(int idx) const {
    return (idx >= 0 && idx < LINE_SENSOR_COUNT) ? calMax_[idx] : 3600;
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
      sum += (span >= 250) ? (calMin_[i] + (span * sensitivityPct_) / 100) : ((4095 * sensitivityPct_) / 100);
    }
    return (int)(sum / LINE_SENSOR_COUNT);
  }
  bool lineDetected() const { return lineDetected_; }
  float lineError() const { return lineError_; }
  int lastLineDir() const { return lastLineDir_; } // -1 = Kiri, +1 = Kanan
  int sharpTurnDir() const { return sharpTurnDir_; } // -1 = Siku 90 Kiri, +1 = Siku 90 Kanan, 0 = Normal
  bool flameDetected() const { return flameDetected_; }
  int flameRaw() const { return flameRaw_; }
  bool fanOn() const { return fanOn_; }
  int fanPwmPct() const { return fanPwmPct_; }

private:
  uint8_t lineState_[LINE_SENSOR_COUNT] = {0, 0, 0, 0, 0};
  int lineRaw_[LINE_SENSOR_COUNT] = {0, 0, 0, 0, 0};
  int calMin_[LINE_SENSOR_COUNT] = {400, 400, 400, 400, 400};
  int calMax_[LINE_SENSOR_COUNT] = {3600, 3600, 3600, 3600, 3600};
  uint8_t lineMask_[LINE_SENSOR_COUNT] = {1, 1, 1, 1, 1};
  bool lineEnabled_ = true;
  bool lineActiveLow_ = LINE_ACTIVE_LOW;
  int sensitivityPct_ = 50;
  int manualThreshold_ = 0;
  bool calibrating_ = false;
  unsigned long calEndAt_ = 0;
  bool lineDetected_ = false;
  float lineError_ = 0.0f;
  float lastValidError_ = 0.0f;
  int lastLineDir_ = 1; // Memori sisi terakhir garis (-1 = Kiri, +1 = Kanan)
  int sharpTurnDir_ = 0; // Deteksi tikungan siku 90 derajat
  bool flameDetected_ = false;
  int flameRaw_ = 0;
  bool fanOn_ = false;
  int fanPwmPct_ = 0;
};
