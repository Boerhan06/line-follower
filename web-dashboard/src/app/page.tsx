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
import { LogCard } from "@/components/LogCard";
import type { DriveCommand, RobotMode } from "@/types/robot";

export default function CockpitPage() {
  const {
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
  const [manualSpeed, setManualSpeed] = useState(145);
  const [activeCmd, setActiveCmd] = useState<DriveCommand | null>(null);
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
      addLog("WARN", "Sensor api mendeteksi nyala api (atau pin sensor belum terpasang)");
    } else if (!telemetry.flameDetected && prevFlameRef.current) {
      addLog("OK", "Sensor api kembali aman");
    }
    prevFlameRef.current = telemetry.flameDetected;
  }, [telemetry.flameDetected, playFlameAlert, addLog]);

  const stopHold = useCallback(() => {
    if (holdTimerRef.current) {
      clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setActiveCmd((prev) => {
      if (prev) sendDrive("STOP", 0);
      return null;
    });
  }, [sendDrive]);

  const startHold = useCallback(
    (cmd: DriveCommand) => {
      playDrive(cmd === "STOP");
      if (cmd === "STOP") {
        stopHold();
        sendDrive("STOP", 0);
        return;
      }
      if (holdTimerRef.current) clearInterval(holdTimerRef.current);
      setActiveCmd(cmd);
      sendDrive(cmd, manualSpeed);
      holdTimerRef.current = setInterval(() => {
        sendDrive(cmd, manualSpeed);
      }, 240);
    },
    [manualSpeed, sendDrive, stopHold, playDrive]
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
      {/* Header (Sticky Navbar) */}
      <header className="sticky top-0 z-40 border-b border-[#1e2127] bg-[#101216]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#f4f6f8] shadow-sm">
              <svg width="36" height="36" viewBox="0 0 64 64" fill="none" aria-hidden="true">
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
              <h1 className="text-xl font-bold tracking-tight">Mobil Elmo</h1>
              <div className="flex items-center gap-2 text-xs text-[#8b929e]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    connected ? "bg-[#c8f135]" : "bg-[#ef4444]"
                  }`}
                  aria-hidden="true"
                />
                <span className="font-mono">
                  {loading
                    ? "Menghubungkan..."
                    : connected
                      ? source === "SIMULATOR"
                        ? "Simulator"
                        : `${espIp} · ${latencyMs}ms`
                      : "Terputus"}
                </span>
                {gamepadConnected && (
                  <span className="rounded-md bg-[#c8f135]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#c8f135]">
                    Stick PS
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Source Switch + IP Popover */}
          <div className="relative flex items-center gap-2">
            <div className="flex rounded-full border border-[#262a31] bg-[#16181c] p-1">
              <button
                type="button"
                onClick={() => setSource("SIMULATOR")}
                aria-pressed={source === "SIMULATOR"}
                className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold transition ${
                  source === "SIMULATOR"
                    ? "bg-[#c8f135] text-[#0b0c0e]"
                    : "text-[#8b929e] hover:text-white"
                }`}
              >
                Simulator
              </button>
              <button
                type="button"
                onClick={() => setSource("ESP32")}
                aria-pressed={source === "ESP32"}
                className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold transition ${
                  source === "ESP32"
                    ? "bg-[#c8f135] text-[#0b0c0e]"
                    : "text-[#8b929e] hover:text-white"
                }`}
              >
                Wi-Fi
              </button>
            </div>

            <div className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-[#262a31] bg-[#16181c] p-1">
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
              className="inline-flex min-h-[38px] items-center rounded-full border border-[#262a31] bg-[#16181c] px-3.5 text-xs font-semibold text-[#d4d8e0] transition hover:border-[#c8f135] hover:text-white"
            >
              OTA
            </Link>

            <button
              type="button"
              onClick={() => setIpPopoverOpen((v) => !v)}
              aria-expanded={ipPopoverOpen}
              className="min-h-[38px] rounded-full border border-[#262a31] bg-[#16181c] px-3.5 text-xs font-semibold text-[#d4d8e0] transition hover:border-[#c8f135] hover:text-white"
            >
              Atur IP
            </button>

            {ipPopoverOpen && (
              <form
                onSubmit={handleApplyIp}
                className="absolute top-12 right-0 z-30 flex w-64 flex-col gap-2.5 rounded-2xl border border-[#2c313a] bg-[#16181c] p-3.5 shadow-xl"
              >
                <label htmlFor="espIpInput" className="text-xs font-semibold text-[#d4d8e0]">
                  IP ESP32-S3
                </label>
                <input
                  id="espIpInput"
                  type="text"
                  value={ipDraft}
                  onChange={(e) => setIpDraft(e.target.value)}
                  placeholder="192.168.4.1"
                  className="min-h-[38px] rounded-xl border border-[#2c313a] bg-[#0b0c0e] px-3 font-mono text-xs text-white outline-none focus:border-[#c8f135]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIpPopoverOpen(false)}
                    className="min-h-[34px] rounded-lg px-3 text-xs font-semibold text-[#8b929e] hover:text-white"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    className="min-h-[34px] rounded-lg bg-[#c8f135] px-3.5 text-xs font-bold text-[#0b0c0e] hover:bg-[#d8fa5c]"
                  >
                    Konek
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Mode Selector */}
          <div className="flex items-center gap-1 rounded-full border border-[#262a31] bg-[#16181c] p-1">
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

      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
        {/* Connection Error Banner */}
        {errorMsg && (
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
          className="grid grid-cols-1 gap-5 lg:grid-cols-12"
        >
          {/* Left Column (4 cols): Trajectory Projection Map */}
          <div className="lg:col-span-4">
            <TrajectoryMap
              telemetry={telemetry}
              trail={trail}
              heading={heading}
              distanceMeters={distanceMeters}
              runSeconds={runSeconds}
              onReset={() => {
                playClick();
                resetTrajectory();
              }}
            />
          </div>

          {/* Center Column (3 cols): PID Tuning + Sensors & Fan */}
          <div className="flex flex-col gap-5 lg:col-span-3">
            <PidTuningCard
              pid={telemetry.pid}
              baseSpeed={telemetry.baseSpeed}
              isSimulator={telemetry.isSimulator}
              onSave={async (pid, speed) => {
                const ok = await savePid(pid, speed);
                if (ok) playSave();
                return ok;
              }}
            />
            <SensorsFanCard
              telemetry={telemetry}
              onFanChange={(on, pwm) => {
                playFan(on);
                setFan(on, pwm);
              }}
              onToggleSimFlame={() => {
                playClick();
                toggleSimFlame();
              }}
            />
          </div>

          {/* Right Column (5 cols): Emergency Switch + 3D Stage + Speed Gauges */}
          <div className="flex flex-col gap-5 lg:col-span-5">
            {/* Emergency Stop Card */}
            <section
              className={`flex items-center justify-between gap-4 rounded-[22px] border px-5 py-3.5 transition ${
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
              className="relative rounded-[22px] border border-[#262a31] bg-[#16181c] px-4 pt-4 pb-5"
              aria-labelledby="stageHeading"
            >
              <div className="mb-1 flex items-center justify-between px-1">
                <h2 id="stageHeading" className="text-sm font-bold text-white">
                  Unit 3D
                </h2>
                <span className="rounded-lg bg-[#1e2127] px-2.5 py-1 text-[11px] font-bold text-[#c8f135]">
                  {telemetry.state}
                </span>
              </div>

              <Robot3DStage telemetry={telemetry} />

              <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#23272e] pt-3.5">
                <div className="flex items-center gap-1.5" role="group" aria-label="Kendali Manual">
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
                      className={`min-h-[40px] rounded-xl px-3 text-xs font-bold select-none transition ${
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

                <div className="flex items-center gap-2">
                  <label htmlFor="manualSpd" className="text-[11px] text-[#8b929e]">
                    PWM
                  </label>
                  <input
                    id="manualSpd"
                    type="range"
                    min={60}
                    max={255}
                    step={5}
                    value={manualSpeed}
                    onChange={(e) => setManualSpeed(Number(e.target.value))}
                    className="lime-slider !w-24"
                  />
                  <span className="w-8 font-mono text-xs text-[#c8f135] tabular-nums">
                    {manualSpeed}
                  </span>
                </div>
              </div>
            </section>

            {/* Radial Speed Gauges */}
            <SpeedGaugeCluster leftPwm={telemetry.leftPwm} rightPwm={telemetry.rightPwm} />
          </div>
        </motion.div>

        {/* Bottom Full-Width PID Stability Chart */}
        <PidStabilityChart telemetry={telemetry} />

        {/* Real-time Diagnostic Log Card */}
        <LogCard logs={logs} onClear={clearLogs} />
      </main>
    </div>
  );
}
