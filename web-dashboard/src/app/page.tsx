"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useRobotTelemetry } from "@/hooks/useRobotTelemetry";
import { useCockpitAudio } from "@/hooks/useCockpitAudio";
import { useGamepadControl } from "@/hooks/useGamepadControl";
import { Robot3DStage } from "@/components/Robot3DStage";
import { TrajectoryMap } from "@/components/TrajectoryMap";
import { PidTuningCard } from "@/components/PidTuningCard";
import { SensorsFanCard } from "@/components/SensorsFanCard";
import { SpeedGaugeCluster } from "@/components/SpeedGaugeCluster";
import { PidStabilityChart } from "@/components/PidStabilityChart";
import { TelemetryChartsGrid } from "@/components/TelemetryChartsGrid";
import { LogCard } from "@/components/LogCard";
import { AnalogStick } from "@/components/AnalogStick";
import { VisionFireCard } from "@/components/VisionFireCard";
import type { DriveCommand, RobotMode } from "@/types/robot";

export default function CockpitPage() {
  const {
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
  } = useRobotTelemetry();

  const {
    playing: audioOn,
    bgmVolume,
    setBgmVolume,
    toggleAudio,
    updateEngine,
    updateFanSound,
    playClick,
    playDrive,
    playFan,
    playSave,
    playEstop,
    playFlameAlert,
  } = useCockpitAudio();
  const [ipDraft, setIpDraft] = useState(espIp);
  const [ipPopoverOpen, setIpPopoverOpen] = useState(false);
  const [staSsid, setStaSsid] = useState("Hane");
  const [staPass, setStaPass] = useState("");
  const [staSaving, setStaSaving] = useState(false);
  const [staInfo, setStaInfo] = useState<string>("");

  useEffect(() => {
    setIpDraft(espIp);
  }, [espIp]);
  const [manualSpeed, setManualSpeed] = useState(145);
  const [controlTab, setControlTab] = useState<"analog" | "buttons">("analog");
  const [activeCmd, setActiveCmd] = useState<DriveCommand | null>(null);
  const activeCmdRef = useRef<DriveCommand | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const prevFlameRef = useRef<boolean>(false);

  // Suara mesin / gas real-time mengikuti kecepatan PWM motor (mode Auto & Manual)
  useEffect(() => {
    updateEngine(telemetry.leftPwm, telemetry.rightPwm);
  }, [telemetry.leftPwm, telemetry.rightPwm, updateEngine]);

  // Suara tiupan angin kipas 4010 real-time saat kipas aktif (manual / pemadam api)
  useEffect(() => {
    updateFanSound(telemetry.fanOn, telemetry.fanPwm);
  }, [telemetry.fanOn, telemetry.fanPwm, updateFanSound]);

  // Kendali Stick PlayStation (PS4 / PS5 / PS3 / USB Gamepad)
  const { gamepadConnected } = useGamepadControl({
    manualSpeed,
    currentMode: telemetry.mode,
    fanOn: telemetry.fanOn,
    onDrive: (cmd, spd) => {
      if (cmd !== activeCmd) playDrive(cmd === "STOP");
      setActiveCmd(cmd === "STOP" ? null : cmd);
      sendDrive(cmd, spd);
    },
    onModeCycle: (nextMode) => {
      playClick();
      setMode(nextMode);
    },
    onToggleFan: () => {
      const next = !telemetry.fanOn;
      playFan(next);
      setFan(next, 100);
    },
    onEstop: () => {
      playEstop();
      triggerEstop();
    },
    onResetMap: () => {
      playClick();
      resetTrajectory();
    },
    onToggleMusic: toggleAudio,
    onAdjustSpeed: (delta) => {
      playClick();
      setManualSpeed((s) => Math.max(60, Math.min(255, s + delta)));
    },
  });

  // Bunyikan alarm radar singkat & catat log saat sensor api baru mendeteksi api
  useEffect(() => {
    if (telemetry.flameDetected && !prevFlameRef.current) {
      playFlameAlert();
      addLog("WARN", "FLAME", "Sensor api mendeteksi nyala api", "Jika sensor api belum dipasang, upload firmware terbaru dengan INPUT_PULLUP.");
    } else if (!telemetry.flameDetected && prevFlameRef.current) {
      addLog("OK", "FLAME", "Sensor api kembali aman");
    }
    prevFlameRef.current = telemetry.flameDetected;
  }, [telemetry.flameDetected, playFlameAlert, addLog]);

  const stopHold = useCallback(() => {
    if (holdTimerRef.current) {
      clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (activeCmdRef.current !== null) {
      activeCmdRef.current = null;
      setActiveCmd(null);
      sendDrive("STOP", 0);
    }
  }, [sendDrive]);

  const startHold = useCallback(
    (cmd: DriveCommand) => {
      playDrive(cmd === "STOP");
      if (cmd === "STOP") {
        if (holdTimerRef.current) {
          clearInterval(holdTimerRef.current);
          holdTimerRef.current = null;
        }
        activeCmdRef.current = null;
        setActiveCmd(null);
        sendDrive("STOP", 0);
        return;
      }
      if (holdTimerRef.current) clearInterval(holdTimerRef.current);
      activeCmdRef.current = cmd;
      setActiveCmd(cmd);
      sendDrive(cmd, manualSpeed);
      holdTimerRef.current = setInterval(() => {
        sendDrive(cmd, manualSpeed);
      }, 350);
    },
    [manualSpeed, sendDrive, playDrive]
  );

  useEffect(() => {
    const keyMap: Record<string, DriveCommand> = {
      ArrowUp: "FORWARD",
      KeyW: "FORWARD",
      ArrowDown: "BACKWARD",
      KeyS: "BACKWARD",
      ArrowLeft: "LEFT",
      KeyA: "LEFT",
      ArrowRight: "RIGHT",
      KeyD: "RIGHT",
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Escape" && ipPopoverOpen) {
        setIpPopoverOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (e.code === "Space") {
        e.preventDefault();
        startHold("STOP");
        return;
      }
      const cmd = keyMap[e.code];
      if (cmd && !e.repeat) {
        e.preventDefault();
        startHold(cmd);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const cmd = keyMap[e.code];
      if (cmd) stopHold();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      if (holdTimerRef.current) clearInterval(holdTimerRef.current);
    };
  }, [startHold, stopHold, ipPopoverOpen]);

  const isEmergency = telemetry.state === "DARURAT BERHENTI";

  function handleApplyIp(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = ipDraft.trim() || "192.168.4.1";
    setEspIp(cleaned);
    setSource("ESP32");
    setIpPopoverOpen(false);
  }

  return (
    <div className="min-h-screen bg-[#0b0c0e] text-[#f4f6f8]">
      {/* Header (Sticky Navbar — Compact on Mobile, Full on md+) */}
      <header className="sticky top-0 z-40 border-b border-[#1e2127] bg-[#101216]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 md:gap-4 md:px-6 md:py-3.5">
          <div className="flex items-center gap-2.5 md:gap-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f4f6f8] md:h-12 md:w-12 md:shadow-sm">
              <svg className="h-7 w-7 md:h-9 md:w-9" viewBox="0 0 64 64" fill="none" aria-hidden="true">
                <path
                  d="M10 47L25 17H54L39 47H10Z"
                  fill="#0b0c0e"
                  stroke="#c8f135"
                  strokeWidth="5"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight md:text-xl">Mobil Elmo</h1>
              <div className="flex items-center gap-1.5 text-[11px] text-[#8b929e] md:gap-2 md:text-xs">
                <span
                  className={`h-2 w-2 rounded-full ${
                    connected ? "bg-[#c8f135]" : "bg-[#ef4444]"
                  }`}
                  aria-hidden="true"
                />
                <span className="font-mono">
                  {loading
                    ? "Konek..."
                    : connected
                      ? source === "SIMULATOR"
                        ? "Simulator"
                        : `${espIp} · ${latencyMs}ms`
                      : "Terputus"}
                </span>
                {gamepadConnected && (
                  <span className="rounded-md bg-[#c8f135]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#c8f135]">
                    PS
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Source Switch + Controls */}
          <div className="relative flex items-center gap-1.5 md:gap-2">
            <div className="flex rounded-full border border-[#262a31] bg-[#16181c] p-0.5 md:p-1">
              <button
                type="button"
                onClick={() => setSource("SIMULATOR")}
                aria-pressed={source === "SIMULATOR"}
                className={`min-h-[34px] rounded-full px-2.5 text-[11px] font-semibold transition md:px-3.5 md:text-xs ${
                  source === "SIMULATOR"
                    ? "bg-[#c8f135] text-[#0b0c0e]"
                    : "text-[#8b929e] hover:text-white"
                }`}
              >
                Sim
              </button>
              <button
                type="button"
                onClick={() => setSource("ESP32")}
                aria-pressed={source === "ESP32"}
                className={`min-h-[34px] rounded-full px-2.5 text-[11px] font-semibold transition md:px-3.5 md:text-xs ${
                  source === "ESP32"
                    ? "bg-[#c8f135] text-[#0b0c0e]"
                    : "text-[#8b929e] hover:text-white"
                }`}
              >
                Wi-Fi
              </button>
            </div>

            <div className="hidden min-h-[38px] items-center gap-2 rounded-full border border-[#262a31] bg-[#16181c] p-1 md:inline-flex">
              <button
                type="button"
                onClick={toggleAudio}
                aria-pressed={audioOn}
                className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                  audioOn
                    ? "bg-[#c8f135] text-[#0b0c0e]"
                    : "text-[#d4d8e0] hover:text-white"
                }`}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  {audioOn ? (
                    <>
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                    </>
                  ) : (
                    <line x1="23" y1="9" x2="17" y2="15" />
                  )}
                </svg>
                <span>{audioOn ? "Musik On" : "Musik"}</span>
              </button>

              {audioOn && (
                <div className="flex items-center gap-1.5 pr-2">
                  <input
                    type="range"
                    aria-label="Volume backsound"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(bgmVolume * 100)}
                    onChange={(e) => setBgmVolume(Number(e.target.value) / 100)}
                    className="lime-slider !w-16"
                  />
                  <span className="w-7 font-mono text-[11px] text-[#c8f135] tabular-nums">
                    {Math.round(bgmVolume * 100)}%
                  </span>
                </div>
              )}
            </div>

            <Link
              href="/ota"
              className="hidden min-h-[38px] items-center rounded-full border border-[#262a31] bg-[#16181c] px-3.5 text-xs font-semibold text-[#d4d8e0] transition hover:border-[#c8f135] hover:text-white md:inline-flex"
            >
              OTA
            </Link>

            <button
              type="button"
              onClick={() => setIpPopoverOpen((v) => !v)}
              aria-expanded={ipPopoverOpen}
              className="min-h-[38px] rounded-full border border-[#262a31] bg-[#16181c] px-3 text-[11px] font-semibold text-[#d4d8e0] transition hover:border-[#c8f135] hover:text-white md:px-3.5 md:text-xs"
            >
              IP
            </button>

            {ipPopoverOpen && (
              <>
                <div
                  className="fixed inset-0 z-40 bg-black/50 md:hidden"
                  onClick={() => setIpPopoverOpen(false)}
                  aria-hidden="true"
                />
                <div className="fixed inset-x-3 bottom-20 z-50 flex flex-col gap-3 rounded-2xl border border-[#2c313a] bg-[#16181c] p-4 md:absolute md:inset-x-auto md:top-12 md:right-0 md:bottom-auto md:w-72 md:p-4 md:shadow-xl">
                  <form onSubmit={handleApplyIp} className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <label htmlFor="espIpInput" className="text-xs font-semibold text-[#d4d8e0]">
                        IP ESP32-S3
                      </label>
                      <button
                        type="button"
                        onClick={() => setIpDraft("192.168.4.1")}
                        className="font-mono text-[10px] text-[#c8f135] hover:underline"
                      >
                        Reset 192.168.4.1
                      </button>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        id="espIpInput"
                        type="text"
                        value={ipDraft}
                        onChange={(e) => setIpDraft(e.target.value)}
                        placeholder="192.168.4.1 / mobil-elmo.local"
                        className="min-h-[40px] flex-1 rounded-xl border border-[#2c313a] bg-[#0b0c0e] px-3 font-mono text-xs text-white outline-none focus:border-[#c8f135] md:min-h-[36px]"
                      />
                      <button
                        type="submit"
                        className="min-h-[40px] rounded-xl bg-[#c8f135] px-3.5 text-xs font-bold text-[#0b0c0e] hover:bg-[#d8fa5c] md:min-h-[36px]"
                      >
                        Konek
                      </button>
                    </div>
                  </form>

                  {/* Dual Mode: Sambungkan ESP32 ke Wi-Fi Rumah (misal Hane) supaya Laptop tetap online! */}
                  <div className="border-t border-[#262a31] pt-3">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#d4d8e0]">
                        Gabung Wi-Fi Rumah (Dual)
                      </span>
                      {telemetry.staIp && (
                        <button
                          type="button"
                          onClick={() => {
                            setIpDraft(telemetry.staIp!);
                            setEspIp(telemetry.staIp!);
                            setSource("ESP32");
                          }}
                          className="rounded bg-[#c8f135]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#c8f135]"
                        >
                          {telemetry.staIp}
                        </button>
                      )}
                    </div>
                    <p className="mb-2 text-[11px] leading-snug text-[#8b929e]">
                      Agar laptop tetap konek internet tanpa perlu pindah Wi-Fi.
                    </p>
                    <div className="flex flex-col gap-1.5">
                      <input
                        type="text"
                        value={staSsid}
                        onChange={(e) => setStaSsid(e.target.value)}
                        placeholder="Nama Wi-Fi (misal: Hane)"
                        className="min-h-[36px] rounded-xl border border-[#2c313a] bg-[#0b0c0e] px-3 text-xs text-white outline-none focus:border-[#c8f135]"
                      />
                      <input
                        type="password"
                        value={staPass}
                        onChange={(e) => setStaPass(e.target.value)}
                        placeholder="Password Wi-Fi"
                        className="min-h-[36px] rounded-xl border border-[#2c313a] bg-[#0b0c0e] px-3 text-xs text-white outline-none focus:border-[#c8f135]"
                      />
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setIpPopoverOpen(false)}
                          className="min-h-[36px] rounded-lg px-2.5 text-xs font-semibold text-[#8b929e] hover:text-white"
                        >
                          Tutup
                        </button>
                        <button
                          type="button"
                          disabled={staSaving}
                          onClick={async () => {
                            setStaSaving(true);
                            setStaInfo("Menghubungkan (~6s)...");
                            const res = await configureStaWifi(staSsid, staPass);
                            setStaSaving(false);
                            if (res.ok && res.staIp) {
                              setStaInfo(`IP Baru: ${res.staIp} (klik untuk pakai)`);
                              setIpDraft(res.staIp);
                            } else {
                              setStaInfo(staSsid ? "Gagal konek router (cek pass)" : "Dimatikan");
                            }
                          }}
                          className="min-h-[36px] flex-1 rounded-xl border border-[#c8f135]/60 bg-[#c8f135]/15 px-3 text-xs font-bold text-[#c8f135] hover:bg-[#c8f135] hover:text-[#0b0c0e] disabled:opacity-50"
                        >
                          {staSaving ? "Konek..." : "Simpan ke ESP32"}
                        </button>
                      </div>
                      {staInfo && (
                        <p className="mt-0.5 font-mono text-[11px] text-[#c8f135]">{staInfo}</p>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Desktop Mode Selector (Moved to Sticky Bottom Bar on Mobile) */}
          <div className="hidden items-center gap-1 rounded-full border border-[#262a31] bg-[#16181c] p-1 md:flex">
            {(["IDLE", "AUTO", "MANUAL"] as RobotMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  playClick();
                  setMode(m);
                }}
                aria-pressed={telemetry.mode === m}
                className={`min-h-[36px] rounded-full px-3.5 text-xs font-bold transition ${
                  telemetry.mode === m
                    ? "bg-[#f4f6f8] text-[#0b0c0e]"
                    : "text-[#8b929e] hover:text-white"
                }`}
              >
                {m === "IDLE" ? "Siaga" : m === "AUTO" ? "Auto" : "Manual"}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-3 pt-3.5 pb-24 md:px-6 md:py-5">
        {/* Connection Error Banner */}
        {source === "ESP32" && errorMsg && (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#ef4444]/60 bg-[#ef4444]/10 px-4 py-3 text-xs text-[#fecaca]"
          >
            <span>Gagal terhubung ke {espIp}. Periksa koneksi Wi-Fi ESP32.</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={retryConnect}
                className="min-h-[34px] rounded-lg bg-[#ef4444] px-3 font-semibold text-white hover:bg-[#dc2626]"
              >
                Ulangi
              </button>
              <button
                type="button"
                onClick={() => setSource("SIMULATOR")}
                className="min-h-[34px] rounded-lg border border-[#3a3f4a] bg-[#16181c] px-3 font-semibold text-white"
              >
                Simulator
              </button>
            </div>
          </div>
        )}

        {/* 3-Column Automotive Cockpit Grid */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="grid grid-cols-1 gap-3 md:gap-5 lg:grid-cols-12"
        >
          {/* Left Column (4 cols): Trajectory Projection Map */}
          <div className="lg:col-span-4">
            <TrajectoryMap
              telemetry={telemetry}
              trail={trail}
              heading={heading}
              preset={trackPreset}
              onPresetChange={(p) => {
                playClick();
                setTrackPreset(p);
              }}
              distanceMeters={distanceMeters}
              runSeconds={runSeconds}
              onReset={() => {
                playClick();
                resetTrajectory();
              }}
            />
          </div>

          {/* Center Column (3 cols): PID Tuning + Sensors & Fan */}
          <div className="flex h-full flex-col gap-3 md:gap-5 lg:col-span-3">
            <PidTuningCard
              pid={telemetry.pid}
              baseSpeed={telemetry.baseSpeed}
              isSimulator={telemetry.isSimulator}
              firmware={telemetry.firmware}
              onSave={async (pid, speed) => {
                const ok = await savePid(pid, speed);
                if (ok) playSave();
                return ok;
              }}
            />
            <div className="flex flex-1 flex-col">
              <SensorsFanCard
                telemetry={telemetry}
                onFanChange={(on, pwm) => {
                  playFan(on);
                  setFan(on, pwm);
                }}
                onLineConfigChange={(cfg) => {
                  playClick();
                  updateLineConfig(cfg);
                }}
                onCalibrateLine={() => {
                  playClick();
                  calibrateLine();
                }}
                onToggleSimFlame={() => {
                  playClick();
                  toggleSimFlame();
                }}
              />
            </div>
          </div>

          {/* Right Column (5 cols): Emergency Switch + 3D Stage + Speed Gauges */}
          <div className="flex h-full flex-col gap-3 md:gap-5 lg:col-span-5">
            {/* Emergency Stop Card */}
            <section
              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 transition md:gap-4 md:rounded-[22px] md:px-5 md:py-3.5 ${
                isEmergency
                  ? "border-[#ef4444] bg-[#ef4444]/15"
                  : "border-[#262a31] bg-[#16181c]"
              }`}
              aria-label="Berhenti Darurat"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ef4444]/20 text-[#ef4444]">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.3"
                    aria-hidden="true"
                  >
                    <path d="M12 2L3 7v6c0 5 3.8 9.2 9 10 5.2-.8 9-5 9-10V7l-9-5z" />
                    <path d="M12 8v5" />
                    <circle cx="12" cy="16.5" r="0.8" fill="currentColor" />
                  </svg>
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white">Emergency Stop</h2>
                  <p className="text-xs text-[#8b929e]">
                    {isEmergency ? "Aktif · Pilih mode untuk lanjut" : "Rem motor & kipas"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={isEmergency}
                onClick={() => {
                  playEstop();
                  triggerEstop();
                }}
                className={`relative flex h-8 w-14 items-center rounded-full p-1 transition ${
                  isEmergency ? "bg-[#ef4444]" : "bg-[#262a31] hover:bg-[#323742]"
                }`}
              >
                <span
                  className={`h-6 w-6 rounded-full transition-transform ${
                    isEmergency
                      ? "translate-x-6 bg-white"
                      : "translate-x-0 bg-[#c8f135]"
                  }`}
                />
              </button>
            </section>

            {/* 3D Robot Stage + Manual Controls */}
            <section
              className="relative flex flex-1 flex-col justify-between rounded-xl border border-[#262a31] bg-[#16181c] p-3.5 md:rounded-[22px] md:px-4 md:pt-4 md:pb-5"
              aria-labelledby="stageHeading"
            >
              <div className="mb-1 flex items-center justify-between px-0.5 md:px-1">
                <h2 id="stageHeading" className="text-sm font-semibold text-white md:font-bold">
                  Unit 3D
                </h2>
                <span className="rounded-lg bg-[#1e2127] px-2 py-0.5 text-[11px] font-bold text-[#c8f135] md:px-2.5 md:py-1">
                  {telemetry.state}
                </span>
              </div>

              <Robot3DStage telemetry={telemetry} />

              <div className="mt-2 flex flex-col gap-3 border-t border-[#23272e] pt-3 md:pt-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex rounded-xl border border-[#262a31] bg-[#111317] p-0.5">
                    <button
                      type="button"
                      onClick={() => setControlTab("analog")}
                      className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-bold transition ${
                        controlTab === "analog"
                          ? "bg-[#c8f135] text-[#0b0c0e]"
                          : "text-[#8b929e] hover:text-white"
                      }`}
                    >
                      Analog
                    </button>
                    <button
                      type="button"
                      onClick={() => setControlTab("buttons")}
                      className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-bold transition ${
                        controlTab === "buttons"
                          ? "bg-[#c8f135] text-[#0b0c0e]"
                          : "text-[#8b929e] hover:text-white"
                      }`}
                    >
                      Tombol
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <label htmlFor="manualSpd" className="text-[11px] text-[#8b929e]">
                      Daya
                    </label>
                    <input
                      id="manualSpd"
                      type="range"
                      min={60}
                      max={255}
                      step={5}
                      value={manualSpeed}
                      onChange={(e) => setManualSpeed(Number(e.target.value))}
                      className="lime-slider !w-24 md:!w-28"
                    />
                    <span className="w-10 text-right font-mono text-xs text-[#c8f135] tabular-nums">
                      {Math.round((manualSpeed / 255) * 100)}%
                    </span>
                  </div>
                </div>

                {controlTab === "analog" ? (
                  <div className="flex flex-col items-center justify-center py-1">
                    <AnalogStick
                      limitPct={Math.round((manualSpeed / 255) * 100)}
                      disabled={telemetry.mode === "AUTO" || Boolean(telemetry.lineCalibrating)}
                      onMove={(x, y, lim) => sendAnalogDrive(x, y, lim)}
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-5 gap-1.5 md:flex md:items-center md:justify-center" role="group" aria-label="Kendali Manual">
                    {(
                      [
                        { cmd: "LEFT", label: "Kiri" },
                        { cmd: "FORWARD", label: "Maju" },
                        { cmd: "STOP", label: "Stop" },
                        { cmd: "BACKWARD", label: "Mundur" },
                        { cmd: "RIGHT", label: "Kanan" },
                      ] as { cmd: DriveCommand; label: string }[]
                    ).map(({ cmd, label }) => (
                      <button
                        key={cmd}
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          startHold(cmd);
                        }}
                        onPointerUp={() => cmd !== "STOP" && stopHold()}
                        onPointerLeave={() => cmd !== "STOP" && activeCmd === cmd && stopHold()}
                        onClick={(e) => {
                          if (e.detail === 0) sendDrive(cmd, manualSpeed);
                        }}
                        className={`min-h-[42px] rounded-xl px-1.5 text-[11px] font-bold select-none transition md:min-h-[40px] md:px-3.5 md:text-xs ${
                          activeCmd === cmd
                            ? "bg-[#c8f135] text-[#0b0c0e]"
                            : cmd === "STOP"
                              ? "border border-[#ef4444]/60 bg-[#ef4444]/15 text-[#fecaca] hover:bg-[#ef4444] hover:text-white"
                              : "border border-[#2b303a] bg-[#1e2127] text-[#e5e7eb] hover:border-[#c8f135]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Radial Speed Gauges */}
            <SpeedGaugeCluster leftPwm={telemetry.leftPwm} rightPwm={telemetry.rightPwm} />
          </div>
        </motion.div>

        {/* Computer Vision Fire Detection & Auto-Start Mission */}
        <VisionFireCard
          robotMode={telemetry.mode}
          robotState={telemetry.state}
          robotFlameDetected={telemetry.flameDetected}
          fanOn={telemetry.fanOn}
          onTriggerAutoStart={() => {
            playFlameAlert();
            setMode("AUTO", true);
          }}
          onLog={addLog}
        />

        {/* Bottom Full-Width PID Stability Chart */}
        <PidStabilityChart telemetry={telemetry} />

        {/* 3 Additional Real-Time Telemetry Charts */}
        <TelemetryChartsGrid telemetry={telemetry} latencyMs={latencyMs} />

        {/* Real-time Diagnostic Log Card */}
        <LogCard logs={logs} onClear={clearLogs} />
      </main>

      {/* Mobile Sticky Bottom Bar (Thumb-Friendly Primary Modes & Quick Actions) */}
      <nav
        aria-label="Navigasi cepat mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#1e2127] bg-[#101216]/95 px-2.5 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur-sm md:hidden"
      >
        <div className="mx-auto flex max-w-md items-center justify-between gap-1.5">
          <div className="flex flex-1 items-center gap-1 rounded-xl border border-[#262a31] bg-[#16181c] p-0.5">
            {(["IDLE", "AUTO", "MANUAL"] as RobotMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  playClick();
                  setMode(m);
                }}
                aria-pressed={telemetry.mode === m}
                className={`min-h-[40px] flex-1 rounded-lg px-2 text-xs font-bold transition ${
                  telemetry.mode === m
                    ? "bg-[#c8f135] text-[#0b0c0e]"
                    : "text-[#8b929e]"
                }`}
              >
                {m === "IDLE" ? "Siaga" : m === "AUTO" ? "Auto" : "Manual"}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={toggleAudio}
            aria-pressed={audioOn}
            aria-label="Toggle musik"
            className={`flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border text-xs font-bold transition ${
              audioOn
                ? "border-[#c8f135] bg-[#c8f135] text-[#0b0c0e]"
                : "border-[#262a31] bg-[#16181c] text-[#d4d8e0]"
            }`}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              {audioOn ? <path d="M15.54 8.46a5 5 0 0 1 0 7.07" /> : <line x1="23" y1="9" x2="17" y2="15" />}
            </svg>
          </button>

          <Link
            href="/ota"
            className="flex min-h-[42px] items-center justify-center rounded-xl border border-[#262a31] bg-[#16181c] px-3 text-xs font-bold text-[#d4d8e0]"
          >
            OTA
          </Link>
        </div>
      </nav>
    </div>
  );
}
