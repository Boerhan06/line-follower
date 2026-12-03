"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ConnectionSource,
  DriveCommand,
  LogEntry,
  LogLevel,
  PidConfig,
  RobotMode,
  RobotTelemetry,
  TrailPoint,
} from "@/types/robot";

const INITIAL_TELEMETRY: RobotTelemetry = {
  device: "ESP32-S3 SuperMini (Sim)",
  isSimulator: true,
  mode: "IDLE",
  state: "SIAGA",
  lineSensors: [0, 0, 1, 0, 0],
  lineDetected: true,
  lineError: 0,
  flameDetected: false,
  flameRaw: 3980,
  fanOn: false,
  fanPwm: 0,
  leftPwm: 0,
  rightPwm: 0,
  baseSpeed: 135,
  pid: { kp: 38.0, ki: 0.0, kd: 18.0 },
  uptimeMs: 0,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function useRobotTelemetry() {
  const [source, setSource] = useState<ConnectionSource>("SIMULATOR");
  const [espIp, setEspIp] = useState<string>("192.168.4.1");
  const [connected, setConnected] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number>(0);

  const [telemetry, setTelemetry] = useState<RobotTelemetry>(INITIAL_TELEMETRY);
  const [trail, setTrail] = useState<TrailPoint[]>([
    { x: 0, y: 0, heading: -Math.PI / 2, severity: "normal" },
  ]);
  const [heading, setHeading] = useState<number>(-Math.PI / 2);
  const [distanceMeters, setDistanceMeters] = useState<number>(0);
  const [runSeconds, setRunSeconds] = useState<number>(0);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const logSeqRef = useRef<number>(1);
  const lastErrLogRef = useRef<string>("");
  const wasConnectedRef = useRef<boolean>(false);

  const addLog = useCallback((level: LogLevel, message: string) => {
    const now = new Date();
    const time = now.toLocaleTimeString("id-ID", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    setLogs((prev) => {
      const next: LogEntry[] = [{ id: logSeqRef.current++, time, level, message }, ...prev];
      return next.length > 80 ? next.slice(0, 80) : next;
    });
  }, []);

  const clearLogs = useCallback(() => {
    setLogs([]);
    lastErrLogRef.current = "";
  }, []);

  // Internal physics state for built-in Simulator & Dead-Reckoning Trajectory
  const simRef = useRef({
    mode: "IDLE" as RobotMode,
    state: "SIAGA",
    pid: { kp: 38.0, ki: 0.0, kd: 18.0 },
    baseSpeed: 135,
    manualCmd: "STOP" as DriveCommand,
    manualSpeed: 135,
    lastManualAt: 0,
    flameDetected: false,
    fanOn: false,
    fanPwm: 0,
    fanTargetPwm: 100,
    extinguishing: false,
    flameClearedAt: 0,
    trackPhase: 0,
    lastError: 0,
    startTime: Date.now(),
  });

  const poseRef = useRef({
    x: 0,
    y: 0,
    heading: -Math.PI / 2,
    lastStepMs: Date.now(),
    activeRunMs: 0,
  });

  const updateDeadReckoning = useCallback(
    (leftPwm: number, rightPwm: number, lineError: number, flameDetected: boolean) => {
      const now = Date.now();
      const dt = Math.min(0.25, Math.max(0.02, (now - poseRef.current.lastStepMs) / 1000));
      poseRef.current.lastStepMs = now;

      // Convert N20 PWM (-255..255) to realistic differential drive velocity (m/s & rad/s)
      const vMax = 0.65; // ~0.65 m/s max speed for N20 line follower
      const wheelBase = 0.12; // 12 cm wheelbase
      const vL = (leftPwm / 255) * vMax;
      const vR = (rightPwm / 255) * vMax;
      const v = (vL + vR) * 0.5;
      const omega = (vL - vR) / wheelBase;

      if (Math.abs(v) > 0.01 || Math.abs(omega) > 0.05) {
        poseRef.current.activeRunMs += dt * 1000;
        setRunSeconds(Math.floor(poseRef.current.activeRunMs / 1000));
      }

      const prevX = poseRef.current.x;
      const prevY = poseRef.current.y;
      const nextHeading = poseRef.current.heading + omega * dt;
      const nextX = prevX + v * Math.cos(nextHeading) * dt;
      const nextY = prevY + v * Math.sin(nextHeading) * dt;

      poseRef.current.x = nextX;
      poseRef.current.y = nextY;
      poseRef.current.heading = nextHeading;
      if (Math.abs(omega) > 0.01) {
        setHeading(nextHeading);
      }

      const stepDist = Math.hypot(nextX - prevX, nextY - prevY);
      if (stepDist > 0.008) {
        setDistanceMeters((d) => d + stepDist);
        const severity: TrailPoint["severity"] = flameDetected
          ? "alert"
          : Math.abs(lineError) >= 1.2 || Math.abs(omega) > 1.8
            ? "turn"
            : "normal";

        setTrail((prev) => {
          const next = [...prev, { x: nextX, y: nextY, heading: nextHeading, severity }];
          return next.length > 500 ? next.slice(next.length - 500) : next;
        });
      }
    },
    []
  );

  const resetTrajectory = useCallback(() => {
    poseRef.current = {
      x: 0,
      y: 0,
      heading: -Math.PI / 2,
      lastStepMs: Date.now(),
      activeRunMs: 0,
    };
    setDistanceMeters(0);
    setRunSeconds(0);
    setHeading(-Math.PI / 2);
    setTrail([{ x: 0, y: 0, heading: -Math.PI / 2, severity: "normal" }]);
  }, []);

  const espBaseUrl = `http://${espIp.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
  const pollBusyRef = useRef<boolean>(false);

  const espFetch = useCallback(
    async (path: string, method: "GET" | "POST" = "GET", payload?: object) => {
      if (method === "GET" && pollBusyRef.current) return null;
      if (method === "GET") pollBusyRef.current = true;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2200);
      const t0 = performance.now();
      try {
        const res = await fetch(`${espBaseUrl}${path}`, {
          method,
          signal: controller.signal,
          headers: payload ? { "Content-Type": "application/json" } : undefined,
          body: payload ? JSON.stringify(payload) : undefined,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as RobotTelemetry;
        setLatencyMs(Math.round(performance.now() - t0));
        if (!wasConnectedRef.current) {
          wasConnectedRef.current = true;
          lastErrLogRef.current = "";
          addLog("OK", `Terhubung ke ESP32-S3 (${espBaseUrl})`);
        }
        setConnected(true);
        setErrorMsg(null);
        setTelemetry(data);
        updateDeadReckoning(data.leftPwm, data.rightPwm, data.lineError, data.flameDetected);
        return data;
      } catch (err) {
        const msg = err instanceof Error ? (err.name === "AbortError" ? "Timeout" : err.message) : "Gagal terhubung";
        wasConnectedRef.current = false;
        setConnected(false);
        const fullErr = `Gagal menghubungi ${espBaseUrl}${path} (${msg}) — cek Wi-Fi LineFollower-S3 atau tegangan baterai`;
        setErrorMsg(`Tidak bisa menghubungi ESP32-S3 di ${espBaseUrl} (${msg}). Pastikan Wi-Fi tersambung.`);
        if (lastErrLogRef.current !== fullErr) {
          lastErrLogRef.current = fullErr;
          addLog("ERROR", fullErr);
        }
        return null;
      } finally {
        clearTimeout(timer);
        if (method === "GET") pollBusyRef.current = false;
      }
    },
    [espBaseUrl, updateDeadReckoning, addLog]
  );

  // Main Polling / Simulation Loop
  useEffect(() => {
    if (source === "ESP32") {
      setLoading(true);
      espFetch("/api/status").finally(() => setLoading(false));
      const id = setInterval(() => {
        espFetch("/api/status");
      }, 250);
      return () => clearInterval(id);
    }

    // Built-in Simulator Loop (10 Hz)
    setConnected(true);
    setLoading(false);
    setErrorMsg(null);
    setLatencyMs(2);

    const id = setInterval(() => {
      const s = simRef.current;
      const now = Date.now();
      let leftPwm = 0;
      let rightPwm = 0;
      let lineSensors: [number, number, number, number, number] = [0, 0, 1, 0, 0];
      let lineError = 0;

      if (s.mode === "AUTO") {
        if (s.flameDetected) {
          s.extinguishing = true;
          s.flameClearedAt = 0;
          s.fanOn = true;
          s.fanPwm = s.fanTargetPwm || 100;
          s.state = "MEMADAMKAN API";
        } else if (s.extinguishing) {
          if (!s.flameClearedAt) s.flameClearedAt = now;
          if (now - s.flameClearedAt < 1500) {
            s.state = "PENDINGINAN KIPAS";
          } else {
            s.extinguishing = false;
            s.fanOn = false;
            s.fanPwm = 0;
          }
        } else {
          s.trackPhase += 0.14;
          const curve = Math.sin(s.trackPhase) * 1.55 + Math.sin(s.trackPhase * 0.45) * 0.45;
          const idx = clamp(Math.round(curve + 2), 0, 4);
          lineSensors = [0, 0, 0, 0, 0];
          lineSensors[idx] = 1;
          if (Math.abs(curve - (idx - 2)) > 0.32) {
            const nIdx = clamp(idx + (curve > idx - 2 ? 1 : -1), 0, 4);
            lineSensors[nIdx] = 1;
          }
          const weights = [-2, -1, 0, 1, 2];
          let sum = 0;
          let cnt = 0;
          for (let i = 0; i < 5; i++) {
            if (lineSensors[i]) {
              sum += weights[i];
              cnt++;
            }
          }
          lineError = cnt > 0 ? Number((sum / cnt).toFixed(2)) : 0;
          const deriv = (lineError - s.lastError) / 0.1;
          s.lastError = lineError;
          const corr = s.pid.kp * lineError + s.pid.kd * deriv * 0.08;
          leftPwm = Math.round(clamp(s.baseSpeed + corr, -255, 255));
          rightPwm = Math.round(clamp(s.baseSpeed - corr, -255, 255));
          s.state = "MENGIKUTI GARIS";
        }
      } else if (s.mode === "MANUAL") {
        if (s.manualCmd !== "STOP" && now - s.lastManualAt > 650) {
          s.manualCmd = "STOP";
        }
        const spd = s.manualSpeed;
        const turn = Math.round(spd * 0.72);
        if (s.manualCmd === "FORWARD") {
          leftPwm = spd;
          rightPwm = spd;
          s.state = "MANUAL: MAJU";
        } else if (s.manualCmd === "BACKWARD") {
          leftPwm = -spd;
          rightPwm = -spd;
          s.state = "MANUAL: MUNDUR";
        } else if (s.manualCmd === "LEFT") {
          leftPwm = -turn;
          rightPwm = turn;
          s.state = "MANUAL: BELOK KIRI";
        } else if (s.manualCmd === "RIGHT") {
          leftPwm = turn;
          rightPwm = -turn;
          s.state = "MANUAL: BELOK KANAN";
        } else {
          s.state = "KONTROL MANUAL";
        }
      }

      const nextTelemetry: RobotTelemetry = {
        device: "ESP32-S3 SuperMini (Sim)",
        isSimulator: true,
        mode: s.mode,
        state: s.state,
        lineSensors,
        lineDetected: true,
        lineError,
        flameDetected: s.flameDetected,
        flameRaw: s.flameDetected ? 410 : 3980,
        fanOn: s.fanOn,
        fanPwm: s.fanPwm,
        leftPwm,
        rightPwm,
        baseSpeed: s.baseSpeed,
        pid: { ...s.pid },
        uptimeMs: now - s.startTime,
      };

      setTelemetry(nextTelemetry);
      updateDeadReckoning(leftPwm, rightPwm, lineError, s.flameDetected);
    }, 100);

    return () => clearInterval(id);
  }, [source, espFetch, updateDeadReckoning]);

  // --- Commands ---
  const setMode = useCallback(
    async (mode: RobotMode) => {
      if (source === "ESP32") {
        const res = await espFetch("/api/mode", "POST", { mode });
        if (res) addLog("INFO", `Mode ESP32 diubah ke ${mode}`);
        return;
      }
      simRef.current.mode = mode;
      simRef.current.extinguishing = false;
      if (mode === "IDLE") {
        simRef.current.fanOn = false;
        simRef.current.fanPwm = 0;
        simRef.current.state = "SIAGA";
      } else if (mode === "MANUAL") {
        simRef.current.manualCmd = "STOP";
        simRef.current.state = "KONTROL MANUAL";
      } else {
        simRef.current.state = "MENGIKUTI GARIS";
      }
      addLog("INFO", `Mode Simulator diubah ke ${mode}`);
    },
    [source, espFetch, addLog]
  );

  const sendDrive = useCallback(
    async (cmd: DriveCommand, speed: number) => {
      if (source === "ESP32") {
        const res = await espFetch("/api/control", "POST", { cmd, speed });
        if (res && cmd !== "STOP") {
          addLog("OK", `Kirim ${cmd} (PWM ${speed}) -> respon L:${res.leftPwm} R:${res.rightPwm}`);
        }
        return;
      }
      simRef.current.mode = "MANUAL";
      simRef.current.manualCmd = cmd;
      simRef.current.manualSpeed = clamp(Math.round(speed), 40, 255);
      simRef.current.lastManualAt = Date.now();
    },
    [source, espFetch, addLog]
  );

  const setFan = useCallback(
    async (on: boolean, pwm: number) => {
      if (source === "ESP32") {
        const res = await espFetch("/api/fan", "POST", { on, pwm });
        if (res) addLog("INFO", `Kipas ESP32 ${on ? `ON (${pwm}%)` : "OFF"}`);
        return;
      }
      simRef.current.fanTargetPwm = clamp(Math.round(pwm), 0, 100);
      simRef.current.fanOn = on && simRef.current.fanTargetPwm > 0;
      simRef.current.fanPwm = simRef.current.fanOn ? simRef.current.fanTargetPwm : 0;
      addLog("INFO", `Kipas Simulator ${on ? `ON (${pwm}%)` : "OFF"}`);
    },
    [source, espFetch, addLog]
  );

  const savePid = useCallback(
    async (pid: PidConfig, baseSpeed: number) => {
      if (source === "ESP32") {
        const res = await espFetch("/api/pid", "POST", { ...pid, baseSpeed });
        if (res) {
          addLog("OK", `PID disimpan ke Flash (Kp:${pid.kp} Ki:${pid.ki} Kd:${pid.kd} PWM:${baseSpeed})`);
          return true;
        }
        addLog("ERROR", "Gagal menyimpan PID ke ESP32-S3");
        return false;
      }
      simRef.current.pid = {
        kp: clamp(pid.kp, 0, 200),
        ki: clamp(pid.ki, 0, 50),
        kd: clamp(pid.kd, 0, 200),
      };
      simRef.current.baseSpeed = clamp(Math.round(baseSpeed), 40, 255);
      addLog("OK", `PID Simulator diperbarui (Kp:${pid.kp} Ki:${pid.ki} Kd:${pid.kd} PWM:${baseSpeed})`);
      return true;
    },
    [source, espFetch, addLog]
  );

  const triggerEstop = useCallback(async () => {
    if (source === "ESP32") {
      await espFetch("/api/estop", "POST", {});
      addLog("WARN", "Emergency Stop dikirim ke ESP32-S3");
      return;
    }
    simRef.current.mode = "IDLE";
    simRef.current.extinguishing = false;
    simRef.current.manualCmd = "STOP";
    simRef.current.fanOn = false;
    simRef.current.fanPwm = 0;
    simRef.current.state = "DARURAT BERHENTI";
    addLog("WARN", "Emergency Stop diaktifkan (Simulator)");
  }, [source, espFetch, addLog]);

  const toggleSimFlame = useCallback(() => {
    simRef.current.flameDetected = !simRef.current.flameDetected;
  }, []);

  const retryConnect = useCallback(() => {
    if (source === "ESP32") {
      setLoading(true);
      espFetch("/api/status").finally(() => setLoading(false));
    }
  }, [source, espFetch]);

  return {
    source,
    setSource,
    espIp,
    setEspIp,
    connected,
    loading,
    errorMsg,
    latencyMs,
    telemetry,
    trail,
    heading,
    distanceMeters,
    runSeconds,
    resetTrajectory,
    setMode,
    sendDrive,
    setFan,
    savePid,
    triggerEstop,
    toggleSimFlame,
    retryConnect,
    logs,
    addLog,
    clearLogs,
  };
}
