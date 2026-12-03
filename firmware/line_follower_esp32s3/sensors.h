#pragma once
#include <Arduino.h>
#include "config.h"
#include "motor_tb6612.h"

class RobotSensors {
public:
  void begin() {
    for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
      pinMode(LINE_SENSOR_PINS[i], LINE_ACTIVE_LOW ? INPUT_PULLUP : INPUT_PULLDOWN);
    }

    if (FLAME_USE_ANALOG) {
      analogReadResolution(12);
    } else {
      // INPUT_PULLUP mencegah deteksi api palsu saat sensor api belum dipasang
      pinMode(PIN_FLAME_SENSOR, FLAME_ACTIVE_LOW ? INPUT_PULLUP : INPUT_PULLDOWN);
    }

    // Pastikan MOSFET gate dimulai dalam keadaan LOW (kipas mati)
    pinMode(PIN_FAN_MOSFET, OUTPUT);
    digitalWrite(PIN_FAN_MOSFET, LOW);
    PWM_ATTACH(PIN_FAN_MOSFET, FAN_PWM_FREQ, FAN_PWM_RES, FAN_PWM_CH);
    setFan(false, 0);
  }

  void update() {
    // 1. Baca 5 sensor garis IR
    static const float weights[LINE_SENSOR_COUNT] = {-2.0f, -1.0f, 0.0f, 1.0f, 2.0f};
    float sum = 0.0f;
    int activeCount = 0;

    for (int i = 0; i < LINE_SENSOR_COUNT; i++) {
      int raw = digitalRead(LINE_SENSOR_PINS[i]);
      bool onLine = LINE_ACTIVE_LOW ? (raw == LOW) : (raw == HIGH);
      lineState_[i] = onLine ? 1 : 0;
      if (onLine) {
        sum += weights[i];
        activeCount++;
      }
    }

    lineDetected_ = (activeCount > 0);
    if (lineDetected_) {
      lineError_ = sum / activeCount;
      lastValidError_ = lineError_;
    } else {
      // Jika keluar garis, pertahankan arah belok terakhir untuk recovery
      lineError_ = (lastValidError_ >= 0.0f) ? 2.5f : -2.5f;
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

  bool lineDetected() const { return lineDetected_; }
  float lineError() const { return lineError_; }
  bool flameDetected() const { return flameDetected_; }
  int flameRaw() const { return flameRaw_; }
  bool fanOn() const { return fanOn_; }
  int fanPwmPct() const { return fanPwmPct_; }

private:
  uint8_t lineState_[LINE_SENSOR_COUNT] = {0, 0, 0, 0, 0};
  bool lineDetected_ = false;
  float lineError_ = 0.0f;
  float lastValidError_ = 0.0f;
  bool flameDetected_ = false;
  int flameRaw_ = 0;
  bool fanOn_ = false;
  int fanPwmPct_ = 0;
};
