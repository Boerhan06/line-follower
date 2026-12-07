#pragma once
#include <Arduino.h>
#include "config.h"

// Kompatibilitas ESP32 Arduino Core 2.x dan 3.x untuk LEDC PWM
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  #define PWM_ATTACH(pin, freq, res, ch) ledcAttach(pin, freq, res)
  #define PWM_WRITE(pin, ch, duty)       ledcWrite(pin, duty)
#else
  #define PWM_ATTACH(pin, freq, res, ch) do { ledcSetup(ch, freq, res); ledcAttachPin(pin, ch); } while (0)
  #define PWM_WRITE(pin, ch, duty)       ledcWrite(ch, duty)
#endif

class MotorTB6612 {
public:
  void begin() {
    pinMode(PIN_MOTOR_AIN1, OUTPUT);
    pinMode(PIN_MOTOR_AIN2, OUTPUT);
    pinMode(PIN_MOTOR_BIN1, OUTPUT);
    pinMode(PIN_MOTOR_BIN2, OUTPUT);
    if (PIN_MOTOR_STBY >= 0) {
      pinMode(PIN_MOTOR_STBY, OUTPUT);
    }

    PWM_ATTACH(PIN_MOTOR_PWMA, MOTOR_PWM_FREQ, MOTOR_PWM_RES, MOTOR_CH_LEFT);
    PWM_ATTACH(PIN_MOTOR_PWMB, MOTOR_PWM_FREQ, MOTOR_PWM_RES, MOTOR_CH_RIGHT);

    enable(true);
    stop();
  }

  void enable(bool on) {
    if (PIN_MOTOR_STBY >= 0) {
      digitalWrite(PIN_MOTOR_STBY, on ? HIGH : LOW);
    }
  }

  // Kecepatan: -255 (mundur penuh) sampai +255 (maju penuh)
  // Dilengkapi soft-start ramp agar lonjakan arus start/balik arah motor tidak memicu brownout Wi-Fi
  void drive(int leftSpeed, int rightSpeed) {
    leftSpeed = constrain(leftSpeed, -255, 255);
    rightSpeed = constrain(rightSpeed, -255, 255);

    lastLeft_ = rampToward(lastLeft_, leftSpeed, MOTOR_RAMP_STEP);
    lastRight_ = rampToward(lastRight_, rightSpeed, MOTOR_RAMP_STEP);

    int l = INVERT_MOTOR_LEFT ? -lastLeft_ : lastLeft_;
    int r = INVERT_MOTOR_RIGHT ? -lastRight_ : lastRight_;

    setChannel(PIN_MOTOR_AIN1, PIN_MOTOR_AIN2, PIN_MOTOR_PWMA, MOTOR_CH_LEFT, l);
    setChannel(PIN_MOTOR_BIN1, PIN_MOTOR_BIN2, PIN_MOTOR_PWMB, MOTOR_CH_RIGHT, r);
  }

  // Short-brake TB6612FNG (IN1=HIGH, IN2=HIGH) untuk berhenti cepat
  void brake() {
    digitalWrite(PIN_MOTOR_AIN1, HIGH);
    digitalWrite(PIN_MOTOR_AIN2, HIGH);
    digitalWrite(PIN_MOTOR_BIN1, HIGH);
    digitalWrite(PIN_MOTOR_BIN2, HIGH);
    PWM_WRITE(PIN_MOTOR_PWMA, MOTOR_CH_LEFT, 0);
    PWM_WRITE(PIN_MOTOR_PWMB, MOTOR_CH_RIGHT, 0);
    lastLeft_ = 0;
    lastRight_ = 0;
  }

  // Coast stop (IN1=LOW, IN2=LOW)
  void stop() {
    digitalWrite(PIN_MOTOR_AIN1, LOW);
    digitalWrite(PIN_MOTOR_AIN2, LOW);
    digitalWrite(PIN_MOTOR_BIN1, LOW);
    digitalWrite(PIN_MOTOR_BIN2, LOW);
    PWM_WRITE(PIN_MOTOR_PWMA, MOTOR_CH_LEFT, 0);
    PWM_WRITE(PIN_MOTOR_PWMB, MOTOR_CH_RIGHT, 0);
    lastLeft_ = 0;
    lastRight_ = 0;
  }

  int leftPwm() const { return lastLeft_; }
  int rightPwm() const { return lastRight_; }

private:
  int lastLeft_ = 0;
  int lastRight_ = 0;

  static int rampToward(int current, int target, int maxStep) {
    if (target > current + maxStep) return current + maxStep;
    if (target < current - maxStep) return current - maxStep;
    return target;
  }

  void setChannel(uint8_t in1, uint8_t in2, uint8_t pwmPin, uint8_t ch, int speed) {
    if (speed > 0) {
      int pwm = map(speed, 1, 255, MOTOR_MIN_PWM, 255);
      digitalWrite(in1, HIGH);
      digitalWrite(in2, LOW);
      PWM_WRITE(pwmPin, ch, pwm);
    } else if (speed < 0) {
      int pwm = map(-speed, 1, 255, MOTOR_MIN_PWM, 255);
      digitalWrite(in1, LOW);
      digitalWrite(in2, HIGH);
      PWM_WRITE(pwmPin, ch, pwm);
    } else {
      digitalWrite(in1, LOW);
      digitalWrite(in2, LOW);
      PWM_WRITE(pwmPin, ch, 0);
    }
  }
};
