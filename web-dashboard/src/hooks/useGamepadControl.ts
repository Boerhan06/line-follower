"use client";

import { useEffect, useRef, useState } from "react";
import type { DriveCommand, RobotMode } from "@/types/robot";

interface UseGamepadControlOptions {
  manualSpeed: number;
  currentMode: RobotMode;
  fanOn: boolean;
  onDrive: (cmd: DriveCommand, speed: number) => void;
  onModeCycle: (nextMode: RobotMode) => void;
  onToggleFan: () => void;
  onEstop: () => void;
  onResetMap: () => void;
  onToggleMusic: () => void;
  onAdjustSpeed: (delta: number) => void;
}

const DEADZONE = 0.28;

export function useGamepadControl(opts: UseGamepadControlOptions) {
  const [gamepadName, setGamepadName] = useState<string | null>(null);
  const optsRef = useRef(opts);

  useEffect(() => {
    optsRef.current = opts;
  }, [opts]);

  useEffect(() => {
    if (typeof window === "undefined" || !("getGamepads" in navigator)) return;

    let rafId = 0;
    let lastDriveSentAt = 0;
    let lastCmd: DriveCommand = "STOP";
    let prevButtons: boolean[] = [];

    const onConnect = (e: GamepadEvent) => {
      setGamepadName(e.gamepad.id || "Stick PS");
    };
    const onDisconnect = () => {
      const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
      setGamepadName(pads.length > 0 && pads[0] ? pads[0].id : null);
    };

    window.addEventListener("gamepadconnected", onConnect);
    window.addEventListener("gamepaddisconnected", onDisconnect);

    const poll = () => {
      rafId = requestAnimationFrame(poll);
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = Array.from(pads).find((p) => p && p.connected);

      if (!pad) {
        if (gamepadName !== null) setGamepadName(null);
        return;
      }

      const o = optsRef.current;
      const pressed = pad.buttons.map((b) => b.pressed);
      const justPressed = (idx: number) => Boolean(pressed[idx] && !prevButtons[idx]);

      // --- One-shot action buttons (Standard PlayStation mapping) ---
      // 1 (Circle / O): Emergency Stop
      if (justPressed(1)) {
        o.onEstop();
        lastCmd = "STOP";
      }
      // 3 (Triangle / Δ): Toggle Kipas ON/OFF
      if (justPressed(3)) {
        o.onToggleFan();
      }
      // 2 (Square / □): Ganti Mode (Siaga -> Auto -> Manual -> Siaga)
      if (justPressed(2)) {
        const order: RobotMode[] = ["IDLE", "AUTO", "MANUAL"];
        const next = order[(order.indexOf(o.currentMode) + 1) % order.length];
        o.onModeCycle(next);
      }
      // 4 (L1): Kurangi PWM (-20)
      if (justPressed(4)) {
        o.onAdjustSpeed(-20);
      }
      // 5 (R1): Tambah PWM (+20)
      if (justPressed(5)) {
        o.onAdjustSpeed(20);
      }
      // 8 (Share / Select): Reset Peta
      if (justPressed(8)) {
        o.onResetMap();
      }
      // 9 (Options / Start): Toggle Musik
      if (justPressed(9)) {
        o.onToggleMusic();
      }

      // --- Continuous Driving: D-Pad, Left Stick, R2 (Gas), L2 (Mundur), X (Rem) ---
      const lx = pad.axes[0] ?? 0;
      const ly = pad.axes[1] ?? 0;
      const dUp = pressed[12];
      const dDown = pressed[13];
      const dLeft = pressed[14];
      const dRight = pressed[15];
      const r2Val = pad.buttons[7]?.value ?? 0; // Gas Maju analog
      const l2Val = pad.buttons[6]?.value ?? 0; // Mundur analog
      const crossStop = pressed[0]; // X = Rem / Stop

      let desiredCmd: DriveCommand = "STOP";
      let desiredSpeed = o.manualSpeed;

      if (crossStop) {
        desiredCmd = "STOP";
      } else if (dLeft || lx < -DEADZONE) {
        desiredCmd = "LEFT";
        desiredSpeed = dLeft ? o.manualSpeed : Math.round(60 + Math.abs(lx) * (o.manualSpeed - 60));
      } else if (dRight || lx > DEADZONE) {
        desiredCmd = "RIGHT";
        desiredSpeed = dRight ? o.manualSpeed : Math.round(60 + Math.abs(lx) * (o.manualSpeed - 60));
      } else if (r2Val > 0.12 || dUp || ly < -DEADZONE) {
        desiredCmd = "FORWARD";
        if (r2Val > 0.12) {
          desiredSpeed = Math.round(60 + r2Val * (255 - 60));
        } else if (!dUp) {
          desiredSpeed = Math.round(60 + Math.abs(ly) * (o.manualSpeed - 60));
        }
      } else if (l2Val > 0.12 || dDown || ly > DEADZONE) {
        desiredCmd = "BACKWARD";
        if (l2Val > 0.12) {
          desiredSpeed = Math.round(60 + l2Val * (255 - 60));
        } else if (!dDown) {
          desiredSpeed = Math.round(60 + Math.abs(ly) * (o.manualSpeed - 60));
        }
      }

      const now = performance.now();
      if (desiredCmd !== lastCmd) {
        lastCmd = desiredCmd;
        lastDriveSentAt = now;
        o.onDrive(desiredCmd, desiredSpeed);
      } else if (desiredCmd !== "STOP" && now - lastDriveSentAt >= 180) {
        lastDriveSentAt = now;
        o.onDrive(desiredCmd, desiredSpeed);
      }

      prevButtons = pressed;
    };

    rafId = requestAnimationFrame(poll);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("gamepadconnected", onConnect);
      window.removeEventListener("gamepaddisconnected", onDisconnect);
    };
  }, [gamepadName]);

  return { gamepadConnected: Boolean(gamepadName), gamepadName };
}
