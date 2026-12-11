"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ConnectionSource,
  DriveCommand,
  LineConfig,
  LogEntry,
  LogLevel,
  PidConfig,
  RobotMode,
  RobotTelemetry,
  TrackPreset,
  TrailPoint,
} from "@/types/robot";
import { distanceToTrack, getTrackPoints, getTrackStartPose } from "@/lib/trackMath";

const INITIAL_TELEMETRY: RobotTelemetry = {
  device: "ESP32-S3 SuperMini (Sim)",
  isSimulator: true,
  mode: "IDLE",
  state: "SIAGA",
  lineSensors: [0, 0, 1, 0, 0],
  lineRaw: [3420, 3380, 410, 3410, 3450],
  lineEnabled: true,
  lineActiveLow: true,
  lineSensitivity: 50,
  lineThreshold: 550,
  lineCalibrating: false,
  lineMask: [1, 1, 1, 1, 1],
  lineDetected: true,
  lineError: 0,
  flameDetected: false,
  flameRaw: 3980,
  fanOn: false,
  fanPwm: 0,
  leftPwm: 0,
  rightPwm: 0,
  baseSpeed: 145,
  pid: { kp: 22.0, ki: 0.0, kd: 12.0 },
  uptimeMs: 0,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function useRobotTelemetry() {
  const [source, setSource] = useState<ConnectionSource>("SIMULATOR");
  const [trackPreset, setTrackPresetState] = useState<TrackPreset>("OVAL");
  const [espIp, setEspIpState] = useState<string>("192.168.4.1");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("lf-esp-ip");
      if (saved) setEspIpState(saved);
    } catch (_) {}
  }, []);

  const setEspIp = useCallback((nextIp: string) => {
    const cleaned = nextIp.trim().replace(/^https?:\/\//, "").replace(/\/$/, "") || "192.168.4.1";
    setEspIpState(cleaned);
    try {
      window.localStorage.setItem("lf-esp-ip", cleaned);
    } catch (_) {}
  }, []);
  const [connected, setConnected] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number>(0);

  const [telemetry, setTelemetry] = useState<RobotTelemetry>(INITIAL_TELEMETRY);
  const startPose = getTrackStartPose("OVAL");
  const [trail, setTrail] = useState<TrailPoint[]>([
    { x: startPose.x, y: startPose.y, heading: startPose.heading, severity: "normal" },
  ]);
  const [heading, setHeading] = useState<number>(startPose.heading);
  const [distanceMeters, setDistanceMeters] = useState<number>(0);
  const [runSeconds, setRunSeconds] = useState<number>(0);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const trackPresetRef = useRef<TrackPreset>("OVAL");
  const sourceRef = useRef<ConnectionSource>("SIMULATOR");
  sourceRef.current = source;
  const trackPtsRef = useRef(getTrackPoints("OVAL"));
  const logSeqRef = useRef<number>(1);
  const lastErrLogRef = useRef<string>("");
  const wasConnectedRef = useRef<boolean>(false);
  const lastUptimeRef = useRef<number>(0);
  const consecutiveErrRef = useRef<number>(0);

  const addLog = useCallback((level: LogLevel, sourceTag: string, message: string, detail?: string) => {
    const now = new Date();
    const time = now.toLocaleTimeString("id-ID", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    setLogs((prev) => {
      const next: LogEntry[] = [
        { id: logSeqRef.current++, time, level, source: sourceTag, message, detail },
        ...prev,
      ];
      return next.length > 300 ? next.slice(0, 300) : next;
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
    pid: { kp: 22.0, ki: 0.0, kd: 12.0 },
    baseSpeed: 145,
    manualCmd: "STOP" as DriveCommand,
    manualSpeed: 135,
    manualAnalogX: 0,
    manualAnalogY: 0,
    manualAnalogLimit: 65,
    manualAnalogActive: false,
    lastManualAt: 0,
    lineEnabled: true,
    lineActiveLow: true,
    lineSensitivity: 50,
    lineThreshold: 550,
    lineCalEndAt: 0,
    lineMask: [1, 1, 1, 1, 1] as [number, number, number, number, number],
    flameDetected: false,
    fanOn: false,
    fanPwm: 0,
    fanTargetPwm: 100,
    extinguishing: false,
    flameClearedAt: 0,
    trackPhase: 0,
    lastError: 0,
    lastLineDir: 1,
    lineLostSince: 0,
    startTime: Date.now(),
  });

  const poseRef = useRef({
    x: startPose.x,
    y: startPose.y,
    heading: startPose.heading,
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

  const resetTrajectory = useCallback((presetOverride?: TrackPreset) => {
    const activePreset = presetOverride ?? trackPresetRef.current;
    const sp = getTrackStartPose(activePreset);
    poseRef.current = {
      x: sp.x,
      y: sp.y,
      heading: sp.heading,
      lastStepMs: Date.now(),
      activeRunMs: 0,
    };
    simRef.current.lastError = 0;
    setDistanceMeters(0);
    setRunSeconds(0);
    setHeading(sp.heading);
    setTrail([{ x: sp.x, y: sp.y, heading: sp.heading, severity: "normal" }]);
  }, []);

  const setTrackPreset = useCallback(
    (preset: TrackPreset) => {
      trackPresetRef.current = preset;
      trackPtsRef.current = getTrackPoints(preset);
      setTrackPresetState(preset);
      if (source === "SIMULATOR") {
        resetTrajectory(preset);
      }
    },
    [source, resetTrajectory]
  );

  const espBaseUrl = `http://${espIp.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
  const cleanEspHost = espIp.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const reqChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const pendingDriveRef = useRef<{ cmd: DriveCommand; speed: number } | null>(null);
  const pendingAnalogRef = useRef<{ x: number; y: number; limit: number } | null>(null);
  const busyCountRef = useRef<number>(0);
  const activePollAbortRef = useRef<AbortController | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectedRef = useRef<boolean>(false);
  const wsPingSentAtRef = useRef<number>(0);
  const firmwareRef = useRef<string | undefined>(undefined);

  const wsSend = useCallback((payload: object): boolean => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
        return true;
      } catch (_) {
        return false;
      }
    }
    return false;
  }, []);

  const performEspRequest = useCallback(
    async (path: string, method: "GET" | "POST" = "GET", payload?: object): Promise<RobotTelemetry | null> => {
      const controller = new AbortController();
      if (method === "GET") {
        activePollAbortRef.current = controller;
      }
      const timer = setTimeout(() => controller.abort(), method === "POST" ? 3600 : 3400);
      const t0 = performance.now();
      const proxyUrl = `/api/esp?ip=${encodeURIComponent(espIp)}&path=${encodeURIComponent(path)}`;

      try {
        let res = await fetch(proxyUrl, {
          method,
          signal: controller.signal,
          headers: payload ? { "Content-Type": "application/json" } : undefined,
          body: payload ? JSON.stringify(payload) : undefined,
          cache: "no-store",
        });

        // Fallback langsung dari browser ke ESP32 jika proxy gagal (text/plain = bebas preflight CORS)
        if (!res.ok) {
          try {
            const directRes = await fetch(`${espBaseUrl}${path}`, {
              method,
              signal: controller.signal,
              headers: payload ? { "Content-Type": "text/plain" } : undefined,
              body: payload ? JSON.stringify(payload) : undefined,
              cache: "no-store",
            });
            if (directRes.ok) {
              res = directRes;
            }
          } catch (_) {}
        }

        const raw = await res.json();
        const rtt = Math.round(performance.now() - t0);

        if (res.status === 409) {
          const det = raw?.errorDetail || "Perintah ditolak sementara oleh ESP32.";
          addLog("WARN", "ESP32", det);
          setErrorMsg(det);
          return null;
        }

        if (!res.ok) {
          const code = raw?.errorCode || `HTTP_${res.status}`;
          const det = raw?.errorDetail || res.statusText;
          throw new Error(`${code}: ${det}`);
        }

        const data = raw as RobotTelemetry;
        firmwareRef.current = data.firmware;
        consecutiveErrRef.current = 0;
        setLatencyMs(rtt);

        // Deteksi otomatis ESP32-S3 restart / brownout dari penurunan uptimeMs
        if (lastUptimeRef.current > 2000 && data.uptimeMs < lastUptimeRef.current - 1000) {
          addLog(
            "WARN",
            "BROWNOUT",
            `ESP32-S3 terdeteksi RESTART mendadak! Uptime turun ${(lastUptimeRef.current / 1000).toFixed(1)}s -> ${(data.uptimeMs / 1000).toFixed(1)}s`,
            "Penyebab paling umum: tegangan baterai 7.4V / Buck 5V drop sesaat saat motor N20 menarik arus awal."
          );
        }
        lastUptimeRef.current = data.uptimeMs;

        if (!wasConnectedRef.current) {
          wasConnectedRef.current = true;
          lastErrLogRef.current = "";
          addLog(
            "OK",
            "WIFI",
            `Terhubung ke ${espBaseUrl} (${rtt} ms)`,
            `Device: ${data.device} | Mode: ${data.mode} | State: ${data.state} | Uptime: ${(data.uptimeMs / 1000).toFixed(1)}s | PID(${data.pid.kp}, ${data.pid.ki}, ${data.pid.kd})`
          );
        }
        setConnected(true);
        setErrorMsg(null);
        setTelemetry(data);
        updateDeadReckoning(data.leftPwm, data.rightPwm, data.lineError, data.flameDetected);
        return data;
      } catch (err) {
        const rtt = Math.round(performance.now() - t0);
        const errName = err instanceof Error ? err.name : "UnknownError";
        const errMsg = err instanceof Error ? err.message : String(err);
        // Jika GET sengaja dibatalkan untuk memberi jalan ke perintah POST, abaikan error
        if (method === "GET" && errName === "AbortError" && rtt < 3100) {
          return null;
        }
        const isTimeout = errName === "AbortError" || errMsg.includes("ETIMEDOUT");
        if (sourceRef.current !== "ESP32") return null;
        consecutiveErrRef.current += 1;

        // Toleransi 3x hiccup GET singkat (~2-3 detik) sebelum menampilkan status Terputus agar koneksi terasa mulus
        if (method === "GET" && wasConnectedRef.current && consecutiveErrRef.current < 4) {
          return null;
        }

        wasConnectedRef.current = false;
        setConnected(false);

        const reason = isTimeout ? `Timeout setelah ${rtt} ms (ESP32 tidak merespons)` : `${errMsg}`;
        const detail = `Via Proxy -> ${method} ${espBaseUrl}${path}${payload ? ` | Body: ${JSON.stringify(payload)}` : ""} | RTT: ${rtt}ms | Uptime terakhir: ${(lastUptimeRef.current / 1000).toFixed(1)}s`;

        setErrorMsg(`Tidak bisa menghubungi ESP32-S3 di ${espBaseUrl} (${isTimeout ? "Timeout" : errMsg}).`);

        const errKey = `${method}:${path}:${errMsg}`;
        if (method === "POST" || lastErrLogRef.current !== errKey) {
          lastErrLogRef.current = errKey;
          addLog("ERROR", method === "POST" ? "CMD" : "POLL", reason, detail);
        }
        return null;
      } finally {
        clearTimeout(timer);
        if (method === "GET" && activePollAbortRef.current === controller) {
          activePollAbortRef.current = null;
        }
      }
    },
    [espIp, espBaseUrl, updateDeadReckoning, addLog]
  );

  // Antrian tunggal 1-per-1: perintah POST langsung membatalkan GET yang sedang berjalan agar respons <20ms!
  const espFetch = useCallback(
    (path: string, method: "GET" | "POST" = "GET", payload?: object): Promise<RobotTelemetry | null> => {
      if (method === "GET" && busyCountRef.current > 0) {
        return Promise.resolve(null);
      }
      if (method === "POST" && activePollAbortRef.current) {
        activePollAbortRef.current.abort();
        activePollAbortRef.current = null;
      }
      busyCountRef.current += 1;
      const run = reqChainRef.current.then(
        () => performEspRequest(path, method, payload),
        () => performEspRequest(path, method, payload)
      );
      reqChainRef.current = run.finally(() => {
        busyCountRef.current = Math.max(0, busyCountRef.current - 1);
      });
      return run;
    },
    [performEspRequest]
  );

  // Main Polling / WebSocket / Simulation Loop
  useEffect(() => {
    if (source === "ESP32") {
      let disposed = false;
      let wsReconnectTimer: ReturnType<typeof setTimeout> | null = null;
      let wsPingTimer: ReturnType<typeof setInterval> | null = null;

      const connectWs = () => {
        if (disposed || typeof window === "undefined") return;
        // Browser memblokir ws:// dari halaman https:// atau firmware V17 (HTTP-only)
        if (window.location.protocol === "https:" || firmwareRef.current === "v17") return;

        try {
          const ws = new WebSocket(`ws://${cleanEspHost}:81`);
          wsRef.current = ws;

          ws.onopen = () => {
            if (disposed) {
              ws.close();
              return;
            }
            wsConnectedRef.current = true;
            wasConnectedRef.current = true;
            consecutiveErrRef.current = 0;
            lastErrLogRef.current = "";
            setConnected(true);
            setLoading(false);
            setErrorMsg(null);
            addLog("OK", "WS", `WebSocket aktif: ws://${cleanEspHost}:81 (mode cepat)`);
            wsPingSentAtRef.current = performance.now();
            ws.send(JSON.stringify({ type: "PING", t: Math.round(wsPingSentAtRef.current) }));
          };

          ws.onmessage = (ev) => {
            if (disposed || typeof ev.data !== "string") return;
            try {
              const raw = JSON.parse(ev.data);
              if (raw?.type === "PONG") {
                const rtt = Math.max(1, Math.round(performance.now() - wsPingSentAtRef.current));
                setLatencyMs(rtt);
                return;
              }
              const data = raw as RobotTelemetry;
              if (lastUptimeRef.current > 2000 && data.uptimeMs < lastUptimeRef.current - 1000) {
                addLog(
                  "WARN",
                  "BROWNOUT",
                  `ESP32-S3 terdeteksi RESTART mendadak! Uptime turun ${(lastUptimeRef.current / 1000).toFixed(1)}s -> ${(data.uptimeMs / 1000).toFixed(1)}s`,
                  "Tegangan baterai / Buck 5V drop sesaat saat motor menarik arus awal."
                );
              }
              lastUptimeRef.current = data.uptimeMs;
              setConnected(true);
              setErrorMsg(null);
              setTelemetry(data);
              updateDeadReckoning(data.leftPwm, data.rightPwm, data.lineError, data.flameDetected);
            } catch (_) {}
          };

          ws.onclose = () => {
            if (wsRef.current === ws) wsRef.current = null;
            wsConnectedRef.current = false;
            if (!disposed) {
              wsReconnectTimer = setTimeout(connectWs, 3000);
            }
          };

          ws.onerror = () => {
            ws.close();
          };
        } catch (_) {}
      };

      connectWs();

      wsPingTimer = setInterval(() => {
        if (wsConnectedRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
          wsPingSentAtRef.current = performance.now();
          wsRef.current.send(JSON.stringify({ type: "PING", t: Math.round(wsPingSentAtRef.current) }));
        }
      }, 2000);

      setLoading(true);
      espFetch("/api/status").finally(() => setLoading(false));
      const id = setInterval(() => {
        // Saat WebSocket aktif, hentikan polling HTTP agar ESP32 super ringan & responsif
        if (wsConnectedRef.current) return;
        if (pendingAnalogRef.current) {
          const nextA = pendingAnalogRef.current;
          pendingAnalogRef.current = null;
          espFetch("/api/control", "POST", nextA);
          return;
        }
        if (pendingDriveRef.current) {
          const next = pendingDriveRef.current;
          pendingDriveRef.current = null;
          espFetch("/api/control", "POST", next);
          return;
        }
        espFetch("/api/status");
      }, 450);

      return () => {
        disposed = true;
        clearInterval(id);
        if (wsPingTimer) clearInterval(wsPingTimer);
        if (wsReconnectTimer) clearTimeout(wsReconnectTimer);
        wsConnectedRef.current = false;
        if (wsRef.current) {
          wsRef.current.close();
          wsRef.current = null;
        }
      };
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
          // Baca 5 sensor IR virtual secara fisik terhadap lintasan Oval / Angka 8 yang aktif!
          const pts = trackPtsRef.current;
          const pose = poseRef.current;
          const lookAhead = 0.085; // 8.5 cm di depan poros roda
          const sensorSpacing = 0.026; // jarak antar sensor 2.6 cm
          const lineHalfWidth = 0.036; // lebar deteksi garis

          if (pts.length > 0) {
            lineSensors = [0, 0, 0, 0, 0];
            const cosH = Math.cos(pose.heading);
            const sinH = Math.sin(pose.heading);
            // Vektor ke kanan tegak lurus arah hadap (-sinH, cosH)
            const rightX = -sinH;
            const rightY = cosH;

            for (let i = 0; i < 5; i++) {
              if (!s.lineEnabled || !s.lineMask[i]) continue;
              const lat = (i - 2) * sensorSpacing;
              const sx = pose.x + cosH * lookAhead + rightX * lat;
              const sy = pose.y + sinH * lookAhead + rightY * lat;
              const dist = distanceToTrack(sx, sy, pts);
              if (dist <= lineHalfWidth) {
                lineSensors[i] = 1;
              }
            }
          } else {
            // Mode Bebas: simulasi jalan lurus stabil
            lineSensors = [0, 0, s.lineEnabled && s.lineMask[2] ? 1 : 0, 0, 0];
          }

          const weights = [-4, -2, 0, 2, 4];
          let sum = 0;
          let cnt = 0;
          for (let i = 0; i < 5; i++) {
            if (lineSensors[i]) {
              sum += weights[i];
              cnt++;
            }
          }

          if (!s.lineEnabled) {
            lineError = 0;
            leftPwm = 0;
            rightPwm = 0;
            s.state = "SENSOR GARIS MATI";
          } else {
            if (cnt > 0) {
              lineError = Number(sum.toFixed(2));
              if (lineSensors[0] || lineSensors[1]) s.lastLineDir = -1;
              if (lineSensors[3] || lineSensors[4]) s.lastLineDir = 1;
              s.lineLostSince = 0;
              const deriv = lineError - s.lastError;
              s.lastError = lineError;
              const corr = clamp(s.pid.kp * lineError + s.pid.kd * deriv, -220, 220);
              const pureCenter =
                Boolean(lineSensors[2]) &&
                !lineSensors[0] &&
                !lineSensors[1] &&
                !lineSensors[3] &&
                !lineSensors[4];
              const spd = pureCenter ? Math.min(s.baseSpeed + 25, 220) : s.baseSpeed;
              leftPwm = Math.round(clamp(spd + corr, -255, 255));
              rightPwm = Math.round(clamp(spd - corr, -255, 255));
              s.state = "MENGIKUTI GARIS";
            } else {
              // Garis hilang: cepat putar ke arah sisi terakhir garis (dan balik arah jika > 1.4s belum ketemu)
              if (s.lineLostSince === 0) s.lineLostSince = now;
              const lostMs = now - s.lineLostSince;
              let dir = s.lastLineDir >= 0 ? 1 : -1;
              if (lostMs >= 1400 && lostMs < 4200) dir = -dir;
              lineError = dir > 0 ? 6 : -6;
              const spin = Math.round(clamp(s.baseSpeed * 1.05, 125, 165));
              leftPwm = dir > 0 ? spin : -spin;
              rightPwm = dir > 0 ? -spin : spin;
              s.state = dir > 0 ? "CARI GARIS (KANAN)" : "CARI GARIS (KIRI)";
            }
          }
        }
      } else if (s.mode === "MANUAL") {
        if ((s.manualCmd !== "STOP" || s.manualAnalogActive) && now - s.lastManualAt > 650) {
          s.manualCmd = "STOP";
          s.manualAnalogActive = false;
          s.manualAnalogX = 0;
          s.manualAnalogY = 0;
        }
        if (s.manualAnalogActive) {
          const l = s.manualAnalogY + s.manualAnalogX;
          const r = s.manualAnalogY - s.manualAnalogX;
          const scale = Math.max(100, Math.abs(l), Math.abs(r));
          const maxPwm = Math.round((s.manualAnalogLimit * 255) / 100);
          leftPwm = Math.round((l * maxPwm) / scale);
          rightPwm = Math.round((r * maxPwm) / scale);
          s.state =
            s.manualAnalogY > 12
              ? "ANALOG: MAJU"
              : s.manualAnalogY < -12
                ? "ANALOG: MUNDUR"
                : s.manualAnalogX > 12
                  ? "ANALOG: KANAN"
                  : s.manualAnalogX < -12
                    ? "ANALOG: KIRI"
                    : "KONTROL MANUAL";
        } else {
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
      }

      const isSimCalibrating = s.lineCalEndAt > now;
      if (s.lineCalEndAt > 0 && !isSimCalibrating) {
        s.lineCalEndAt = 0;
        s.state = "KALIBRASI SELESAI";
        addLog("OK", "SIM", "Kalibrasi 5 sensor garis selesai (4 detik)");
      }

      const lineRaw = lineSensors.map((v) => {
        const isLowVal = s.lineActiveLow ? Boolean(v) : !v;
        return isLowVal ? 420 : 3480;
      }) as [number, number, number, number, number];

      const nextTelemetry: RobotTelemetry = {
        device: "ESP32-S3 SuperMini (Sim)",
        isSimulator: true,
        mode: s.mode,
        state: isSimCalibrating ? "KALIBRASI GARIS" : s.state,
        lineSensors,
        lineRaw,
        lineEnabled: s.lineEnabled,
        lineActiveLow: s.lineActiveLow,
        lineSensitivity: s.lineSensitivity,
        lineThreshold: s.lineThreshold,
        lineCalibrating: isSimCalibrating,
        lineMask: [...s.lineMask] as [number, number, number, number, number],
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
    }, 50);

    return () => clearInterval(id);
  }, [source, cleanEspHost, espFetch, updateDeadReckoning, addLog]);

  // --- Commands ---
  const setMode = useCallback(
    async (mode: RobotMode, force = false) => {
      if (source === "ESP32") {
        if (wsSend({ type: "MODE", mode })) {
          addLog("OK", "WS", `Mode -> ${mode}`);
          return;
        }
        addLog("INFO", "CMD", `Mengirim ubah mode -> ${mode}${force ? " (Auto-Start CV)" : ""}`);
        const res = await espFetch("/api/mode", "POST", force ? { mode, force: true } : { mode });
        if (res) addLog("OK", "MODE", `Mode aktif: ${res.mode} (${res.state})`);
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
      addLog("INFO", "SIM", `Mode Simulator diubah ke ${mode}`);
    },
    [source, wsSend, espFetch, addLog]
  );

  const sendDrive = useCallback(
    async (cmd: DriveCommand, speed: number) => {
      if (source === "ESP32") {
        if (wsSend({ type: "DRIVE", cmd, speed })) {
          return;
        }
        // Jika antrian sedang sibuk dan bukan STOP, simpan sebagai perintah terbaru (coalescing)
        if (busyCountRef.current > 0 && cmd !== "STOP") {
          pendingDriveRef.current = { cmd, speed };
          return;
        }
        pendingDriveRef.current = null;
        const res = await espFetch("/api/control", "POST", { cmd, speed });
        if (res) {
          addLog(
            "OK",
            "DRIVE",
            `Perintah ${cmd} (PWM ${speed}) diterima`,
            `Output ESP32 -> Motor Kiri: ${res.leftPwm}, Motor Kanan: ${res.rightPwm} | State: ${res.state} | Uptime: ${(res.uptimeMs / 1000).toFixed(1)}s`
          );
        }
        return;
      }
      simRef.current.mode = "MANUAL";
      simRef.current.manualAnalogActive = false;
      simRef.current.manualCmd = cmd;
      simRef.current.manualSpeed = clamp(Math.round(speed), 40, 255);
      simRef.current.lastManualAt = Date.now();
    },
    [source, wsSend, espFetch, addLog]
  );

  const sendAnalogDrive = useCallback(
    async (x: number, y: number, limitPct: number) => {
      const cx = clamp(Math.round(x), -100, 100);
      const cy = clamp(Math.round(y), -100, 100);
      const clim = clamp(Math.round(limitPct), 10, 100);
      if (source === "ESP32") {
        if (busyCountRef.current > 0 && (cx !== 0 || cy !== 0)) {
          pendingAnalogRef.current = { x: cx, y: cy, limit: clim };
          return;
        }
        pendingAnalogRef.current = null;
        await espFetch("/api/control", "POST", { x: cx, y: cy, limit: clim });
        return;
      }
      simRef.current.mode = "MANUAL";
      simRef.current.manualCmd = "STOP";
      simRef.current.manualAnalogX = cx;
      simRef.current.manualAnalogY = cy;
      simRef.current.manualAnalogLimit = clim;
      simRef.current.manualAnalogActive = cx !== 0 || cy !== 0;
      simRef.current.lastManualAt = Date.now();
    },
    [source, espFetch]
  );

  const setFan = useCallback(
    async (on: boolean, pwm: number) => {
      if (source === "ESP32") {
        if (wsSend({ type: "FAN", on, pwm })) {
          addLog("OK", "WS", `Kipas MOSFET ${on ? `ON (${pwm}%)` : "OFF"}`);
          return;
        }
        const res = await espFetch("/api/fan", "POST", { on, pwm });
        if (res) {
          addLog("OK", "FAN", `Kipas MOSFET ${on ? `ON (${pwm}%)` : "OFF"}`, `Status ESP32: fanOn=${res.fanOn}, fanPwm=${res.fanPwm}%`);
        }
        return;
      }
      simRef.current.fanTargetPwm = clamp(Math.round(pwm), 0, 100);
      simRef.current.fanOn = on && simRef.current.fanTargetPwm > 0;
      simRef.current.fanPwm = simRef.current.fanOn ? simRef.current.fanTargetPwm : 0;
      addLog("INFO", "SIM", `Kipas Simulator ${on ? `ON (${pwm}%)` : "OFF"}`);
    },
    [source, wsSend, espFetch, addLog]
  );

  const savePid = useCallback(
    async (pid: PidConfig, baseSpeed: number) => {
      if (source === "ESP32") {
        if (wsSend({ type: "PID", ...pid, baseSpeed })) {
          addLog("OK", "WS", `PID tersimpan ke Flash NVS (Kp=${pid.kp}, Ki=${pid.ki}, Kd=${pid.kd}, Base=${baseSpeed})`);
          return true;
        }
        const res = await espFetch("/api/pid", "POST", { ...pid, baseSpeed });
        if (res) {
          addLog(
            "OK",
            "PID",
            "PID tersimpan ke Flash NVS ESP32-S3",
            `Kp=${res.pid.kp}, Ki=${res.pid.ki}, Kd=${res.pid.kd}, BasePWM=${res.baseSpeed}`
          );
          return true;
        }
        return false;
      }
      simRef.current.pid = {
        kp: clamp(pid.kp, 0, 200),
        ki: clamp(pid.ki, 0, 50),
        kd: clamp(pid.kd, 0, 200),
      };
      simRef.current.baseSpeed = clamp(Math.round(baseSpeed), 40, 255);
      addLog("OK", "SIM", `PID Simulator diperbarui`, `Kp=${pid.kp}, Ki=${pid.ki}, Kd=${pid.kd}, BasePWM=${baseSpeed}`);
      return true;
    },
    [source, wsSend, espFetch, addLog]
  );

  const updateLineConfig = useCallback(
    async (cfg: LineConfig) => {
      const sens = cfg.sensitivity ?? 50;
      const thr = cfg.threshold;
      if (source === "ESP32") {
        const payload = thr !== undefined ? { ...cfg, sensitivity: sens, threshold: thr } : { ...cfg, sensitivity: sens };
        if (wsSend({ type: "LINE", ...payload })) {
          addLog("OK", "WS", `Sensor garis diperbarui (${cfg.activeLow ? "Hitam" : "Putih"}${thr !== undefined ? `, Thr ${thr}` : ""})`);
          return;
        }
        const res = await espFetch("/api/line-config", "POST", payload);
        if (res) {
          addLog(
            "OK",
            "LINE",
            `Konfigurasi sensor garis disimpan ke Flash`,
            `Aktif: ${cfg.enabled ? "ON" : "OFF"} | ${cfg.activeLow ? "Hitam (<Thr)" : "Putih (>Thr)"} | Threshold: ${res.lineThreshold ?? thr ?? "-"} | Mask: [${cfg.mask.join(",")}]`
          );
        }
        return;
      }
      simRef.current.lineEnabled = cfg.enabled;
      simRef.current.lineActiveLow = cfg.activeLow;
      simRef.current.lineSensitivity = sens;
      if (thr !== undefined) simRef.current.lineThreshold = thr;
      simRef.current.lineMask = [...cfg.mask] as [number, number, number, number, number];
      addLog(
        "INFO",
        "SIM",
        `Sensor garis ${cfg.enabled ? "Aktif" : "Mati"} (${cfg.activeLow ? "Hitam" : "Putih"}, Thr ${simRef.current.lineThreshold})`,
        `Mask: [${cfg.mask.join(",")}]`
      );
    },
    [source, wsSend, espFetch, addLog]
  );

  const calibrateLine = useCallback(async () => {
    if (source === "ESP32") {
      if (wsSend({ type: "CAL" })) {
        addLog("INFO", "WS", "Kalibrasi 4 detik dimulai! Geser mobil kiri-kanan di atas garis hitam & lantai putih.");
        return;
      }
      const res = await espFetch("/api/line-calibrate", "POST", {});
      if (res) {
        addLog(
          "INFO",
          "LINE",
          "Kalibrasi 4 detik dimulai! Geser mobil kiri-kanan di atas garis hitam & lantai putih."
        );
      }
      return;
    }
    simRef.current.mode = "IDLE";
    simRef.current.lineCalEndAt = Date.now() + 4000;
    addLog("INFO", "SIM", "Simulasi kalibrasi 4 detik dimulai...");
  }, [source, wsSend, espFetch, addLog]);

  const triggerEstop = useCallback(async () => {
    if (source === "ESP32") {
      if (wsSend({ type: "ESTOP" })) {
        addLog("WARN", "WS", "Emergency Stop dikirim (instan via WebSocket)");
        return;
      }
      const res = await espFetch("/api/estop", "POST", {});
      addLog("WARN", "ESTOP", "Emergency Stop dikirim ke ESP32-S3", res ? `State: ${res.state} | L:${res.leftPwm} R:${res.rightPwm}` : "Tidak ada respon balasan");
      return;
    }
    simRef.current.mode = "IDLE";
    simRef.current.extinguishing = false;
    simRef.current.manualCmd = "STOP";
    simRef.current.fanOn = false;
    simRef.current.fanPwm = 0;
    simRef.current.state = "DARURAT BERHENTI";
    addLog("WARN", "SIM", "Emergency Stop diaktifkan (Simulator)");
  }, [source, wsSend, espFetch, addLog]);

  const toggleSimFlame = useCallback(() => {
    simRef.current.flameDetected = !simRef.current.flameDetected;
  }, []);

  const configureStaWifi = useCallback(
    async (ssid: string, pass: string): Promise<{ ok: boolean; staIp: string }> => {
      try {
        const res = await fetch(
          `/api/esp?ip=${encodeURIComponent(espIp)}&path=${encodeURIComponent("/api/wifi-sta")}&timeout=9000`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ssid, pass }),
            cache: "no-store",
          }
        );
        if (!res.ok) return { ok: false, staIp: "" };
        const data = (await res.json()) as RobotTelemetry;
        if (data.staIp) {
          addLog("OK", "WIFI", `ESP32 terhubung ke Wi-Fi ${ssid} -> IP: ${data.staIp}`);
          return { ok: true, staIp: data.staIp };
        }
        addLog("WARN", "WIFI", ssid ? `Gagal konek ke Wi-Fi ${ssid} (cek nama/password)` : "Mode Wi-Fi Router dimatikan");
        return { ok: !ssid, staIp: "" };
      } catch (_) {
        return { ok: false, staIp: "" };
      }
    },
    [espIp, addLog]
  );

  const retryConnect = useCallback(() => {
    consecutiveErrRef.current = 0;
    if (source === "ESP32") {
      setLoading(true);
      espFetch("/api/status").finally(() => setLoading(false));
    }
  }, [source, espFetch]);

  return {
    source,
    setSource,
    trackPreset,
    setTrackPreset,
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
    sendAnalogDrive,
    setFan,
    savePid,
    updateLineConfig,
    calibrateLine,
    configureStaWifi,
    triggerEstop,
    toggleSimFlame,
    retryConnect,
    logs,
    addLog,
    clearLogs,
  };
}
