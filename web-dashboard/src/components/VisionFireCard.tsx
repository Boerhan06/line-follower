"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RobotMode } from "@/types/robot";

type MissionStatus = "IDLE" | "WATCHING" | "DISPATCHED" | "EXTINGUISHED";

interface VisionFireCardProps {
  robotMode: RobotMode;
  robotState: string;
  robotFlameDetected: boolean;
  fanOn: boolean;
  onTriggerAutoStart: () => void;
  onLog: (level: "INFO" | "OK" | "WARN" | "ERROR", source: string, msg: string, detail?: string) => void;
}

export function VisionFireCard({
  robotMode,
  robotState,
  robotFlameDetected,
  fanOn,
  onTriggerAutoStart,
  onLog,
}: VisionFireCardProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");

  const [autoStartEnabled, setAutoStartEnabled] = useState(true);
  const [useRoi, setUseRoi] = useState(true);
  const [sensitivity, setSensitivity] = useState(60); // 10..100
  const [holdSec, setHoldSec] = useState(0.8); // detik stabil sebelum START

  const [mission, setMission] = useState<MissionStatus>("IDLE");
  const [camFireNow, setCamFireNow] = useState(false);
  const [firePixelCount, setFirePixelCount] = useState(0);
  const [holdProgress, setHoldProgress] = useState(0);

  // Refs agar loop analisis tidak restart saat state UI berubah
  const cfgRef = useRef({ autoStartEnabled, useRoi, sensitivity, holdSec });
  cfgRef.current = { autoStartEnabled, useRoi, sensitivity, holdSec };
  const missionRef = useRef<MissionStatus>(mission);
  missionRef.current = mission;
  const triggerCbRef = useRef(onTriggerAutoStart);
  triggerCbRef.current = onTriggerAutoStart;
  const logCbRef = useRef(onLog);
  logCbRef.current = onLog;

  const fireSeenSinceRef = useRef<number>(0);
  const fireGoneSinceRef = useRef<number>(0);
  const dispatchedAtRef = useRef<number>(0);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOn(false);
    setCamFireNow(false);
    setFirePixelCount(0);
    setHoldProgress(0);
    setMission("IDLE");
    fireSeenSinceRef.current = 0;
    fireGoneSinceRef.current = 0;
  }, []);

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const cams = list.filter((d) => d.kind === "videoinput");
      setDevices(cams);
      if (!selectedDeviceId && cams[0]?.deviceId) {
        setSelectedDeviceId(cams[0].deviceId);
      }
    } catch (_) {}
  }, [selectedDeviceId]);

  const startCamera = useCallback(
    async (deviceIdOverride?: string) => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraError("Browser tidak mendukung akses kamera (gunakan Chrome/Edge di localhost).");
        return;
      }
      stopCamera();
      setCameraError(null);
      try {
        const devId = deviceIdOverride ?? selectedDeviceId;
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 320 },
            height: { ideal: 240 },
            ...(devId ? { deviceId: { exact: devId } } : { facingMode: "environment" }),
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraOn(true);
        setMission("WATCHING");
        fireSeenSinceRef.current = 0;
        fireGoneSinceRef.current = 0;
        logCbRef.current("OK", "VISION", "Kamera Finish aktif — memantau nyala api lilin");
        refreshDevices();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setCameraError(`Gagal membuka kamera: ${msg}`);
        logCbRef.current("ERROR", "VISION", "Gagal membuka kamera laptop", msg);
      }
    },
    [selectedDeviceId, stopCamera, refreshDevices]
  );

  useEffect(() => {
    refreshDevices();
    return () => stopCamera();
  }, [refreshDevices, stopCamera]);

  // Computer Vision Loop (~15 FPS)
  useEffect(() => {
    if (!cameraOn) return;
    let lastTick = 0;

    const processFrame = (ts: number) => {
      rafRef.current = requestAnimationFrame(processFrame);
      if (ts - lastTick < 66) return; // ~15 FPS
      lastTick = ts;

      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;

      const w = 320;
      const h = 240;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, w, h);
      const frame = ctx.getImageData(0, 0, w, h);
      const data = frame.data;

      const { autoStartEnabled: autoOn, useRoi: roiOn, sensitivity: sens, holdSec: holdS } = cfgRef.current;

      // Area pantau Finish (ROI tengah 70% jika aktif)
      const roiX0 = roiOn ? Math.round(w * 0.15) : 0;
      const roiY0 = roiOn ? Math.round(h * 0.12) : 0;
      const roiX1 = roiOn ? Math.round(w * 0.85) : w;
      const roiY1 = roiOn ? Math.round(h * 0.88) : h;

      // Ambang deteksi warna nyala api lilin berdasarkan sensitivitas (10..100)
      const rMin = Math.round(248 - sens * 0.45); // ~203..243
      const gMin = Math.round(165 - sens * 0.65); // ~100..158
      const rbDiffMin = Math.round(105 - sens * 0.55); // ~50..100
      const minPixels = Math.max(12, Math.round(95 - sens * 0.78)); // ~17..87 piksel

      let count = 0;
      let minX = w,
        minY = h,
        maxX = 0,
        maxY = 0;

      // Sampling step 2px untuk ringan di CPU
      for (let y = roiY0; y < roiY1; y += 2) {
        for (let x = roiX0; x < roiX1; x += 2) {
          const idx = (y * w + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];

          const isWarmFlame = r >= rMin && g >= gMin && r >= g && r - b >= rbDiffMin && b < 210;
          const isHotCore = r >= 248 && g >= 235 && b >= 145 && r - b >= 35;

          if (isWarmFlame || isHotCore) {
            count++;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      const detected = count >= minPixels;
      const now = Date.now();
      setFirePixelCount(count);
      setCamFireNow(detected);

      // Gambar overlay ROI & Bounding Box Api
      if (roiOn) {
        ctx.save();
        ctx.strokeStyle = detected ? "rgba(239,68,68,0.8)" : "rgba(200,241,53,0.45)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(roiX0, roiY0, roiX1 - roiX0, roiY1 - roiY0);
        ctx.restore();
      }

      if (detected && maxX > minX && maxY > minY) {
        const pad = 8;
        const bx = Math.max(2, minX - pad);
        const by = Math.max(2, minY - pad);
        const bw = Math.min(w - bx - 2, maxX - minX + pad * 2);
        const bh = Math.min(h - by - 2, maxY - minY + pad * 2);

        ctx.save();
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 2.5;
        ctx.strokeRect(bx, by, bw, bh);

        ctx.fillStyle = "rgba(239,68,68,0.88)";
        ctx.fillRect(bx, Math.max(0, by - 18), 116, 17);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 10px monospace";
        ctx.fillText(`API (${count} px)`, bx + 5, Math.max(12, by - 6));
        ctx.restore();
      }

      // State Machine Misi Kamera -> Auto-Start Mobil -> Monitor Padam
      const curMission = missionRef.current;
      if (curMission === "WATCHING") {
        if (detected) {
          if (fireSeenSinceRef.current === 0) fireSeenSinceRef.current = now;
          const elapsed = now - fireSeenSinceRef.current;
          const holdMs = Math.max(250, Math.round(holdS * 1000));
          setHoldProgress(Math.min(100, Math.round((elapsed / holdMs) * 100)));

          if (autoOn && elapsed >= holdMs) {
            setMission("DISPATCHED");
            dispatchedAtRef.current = now;
            fireGoneSinceRef.current = 0;
            setHoldProgress(100);
            logCbRef.current(
              "WARN",
              "VISION",
              "Api terdeteksi stabil di kamera Finish! Mengirim AUTO-START ke mobil...",
              `Piksel api: ${count} px | Tahan: ${(elapsed / 1000).toFixed(1)}s`
            );
            triggerCbRef.current();
          }
        } else {
          fireSeenSinceRef.current = 0;
          setHoldProgress(0);
        }
      } else if (curMission === "DISPATCHED") {
        // Setelah mobil berangkat > 2 dtk, pantau apakah api di finish sudah padam
        if (now - dispatchedAtRef.current > 2000) {
          if (!detected) {
            if (fireGoneSinceRef.current === 0) fireGoneSinceRef.current = now;
            if (now - fireGoneSinceRef.current >= 1500) {
              setMission("EXTINGUISHED");
              logCbRef.current(
                "OK",
                "VISION",
                "Kamera Finish mengonfirmasi API PADAM! Misi selesai."
              );
            }
          } else {
            fireGoneSinceRef.current = 0;
          }
        }
      }
    };

    rafRef.current = requestAnimationFrame(processFrame);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [cameraOn]);

  function resetMission() {
    fireSeenSinceRef.current = 0;
    fireGoneSinceRef.current = 0;
    setHoldProgress(0);
    setMission(cameraOn ? "WATCHING" : "IDLE");
    onLog("INFO", "VISION", "Misi kamera Finish di-reset (siap memantau api lagi)");
  }

  const statusBadge =
    mission === "EXTINGUISHED"
      ? { cls: "bg-[#c8f135] text-[#0b0c0e]", label: "API PADAM · SELESAI" }
      : mission === "DISPATCHED"
        ? { cls: "bg-[#ef4444] text-white", label: "MISI AKTIF · MOBIL JALAN" }
        : mission === "WATCHING"
          ? camFireNow
            ? { cls: "bg-[#f59e0b] text-[#0b0c0e]", label: `MENDETEKSI API (${holdProgress}%)` }
            : { cls: "bg-[#1e2127] text-[#c8f135]", label: "MEMANTAU FINISH" }
          : { cls: "bg-[#1e2127] text-[#8b929e]", label: "KAMERA OFF" };

  return (
    <section
      className="mt-4 rounded-xl border border-[#262a31] bg-[#16181c] p-3.5 md:mt-5 md:rounded-[22px] md:p-5"
      aria-labelledby="visionHeading"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1e2127] text-[#c8f135]">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
          </div>
          <div>
            <h2 id="visionHeading" className="text-sm font-bold text-[#f4f6f8] md:text-base">
              Computer Vision · Kamera Deteksi Api Finish
            </h2>
            <p className="text-[11px] text-[#8b929e]">
              Arahkan kamera laptop ke lilin di area Finish. Begitu api terdeteksi stabil, mobil otomatis berangkat (AUTO) dan membidik kipas ke tengah api.
            </p>
          </div>
        </div>

        <span className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-bold ${statusBadge.cls}`}>
          {statusBadge.label}
        </span>
      </div>

      {cameraError && (
        <div className="mb-3 rounded-xl border border-[#ef4444]/50 bg-[#ef4444]/10 px-3 py-2 text-xs text-[#fecaca]">
          {cameraError}
        </div>
      )}

      <div className="grid grid-cols-1 items-stretch gap-3.5 lg:grid-cols-12 lg:gap-4">
        {/* Live Camera Feed + Bounding Box Overlay */}
        <div className="lg:col-span-6">
          <div className="relative h-full min-h-[220px] overflow-hidden rounded-xl border border-[#262a31] bg-[#0d0f12] aspect-video">
            <video ref={videoRef} playsInline muted className="hidden" />
            <canvas ref={canvasRef} className={`h-full w-full object-cover ${cameraOn ? "block" : "hidden"}`} />
            {!cameraOn && (
              <div className="flex h-full flex-col items-center justify-center gap-2.5 p-4 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#262a31] bg-[#16181c] text-[#8b929e]">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                </div>
                <span className="text-xs font-semibold text-[#8b929e]">Kamera Finish belum aktif</span>
                <button
                  type="button"
                  onClick={() => startCamera()}
                  className="min-h-[38px] rounded-xl bg-[#c8f135] px-4 text-xs font-bold text-[#0b0c0e] transition hover:bg-[#d8fa5c]"
                >
                  Nyalakan Kamera
                </button>
              </div>
            )}

            {cameraOn && (
              <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-lg bg-[#0b0c0e]/85 px-2.5 py-1 font-mono text-[10px] font-semibold text-[#f4f6f8] backdrop-blur-sm">
                <span className={`h-2 w-2 rounded-full ${camFireNow ? "animate-pulse bg-[#ef4444]" : "bg-[#c8f135]"}`} />
                <span>{camFireNow ? `API TERDETEKSI (${firePixelCount} px)` : "LIVE · AMAN"}</span>
              </div>
            )}
          </div>
        </div>

        {/* Controls & Mission Telemetry Panel */}
        <div className="flex flex-col gap-2.5 lg:col-span-6">
          {/* Row 1: Camera Actions + Device Selector */}
          <div className="flex flex-wrap items-center gap-2">
            {!cameraOn ? (
              <button
                type="button"
                onClick={() => startCamera()}
                className="min-h-[38px] rounded-xl bg-[#c8f135] px-4 text-xs font-bold text-[#0b0c0e] hover:bg-[#d8fa5c]"
              >
                Aktifkan Kamera
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="min-h-[38px] rounded-xl border border-[#ef4444]/60 bg-[#ef4444]/15 px-3.5 text-xs font-bold text-[#fecaca] hover:bg-[#ef4444] hover:text-white"
              >
                Matikan Kamera
              </button>
            )}

            <button
              type="button"
              onClick={resetMission}
              className="min-h-[38px] rounded-xl border border-[#2c313a] bg-[#1e2127] px-3 text-xs font-bold text-[#e5e7eb] hover:border-[#c8f135]"
            >
              Reset Misi
            </button>

            {devices.length > 0 && (
              <select
                aria-label="Pilih kamera"
                value={selectedDeviceId}
                onChange={(e) => {
                  const next = e.target.value;
                  setSelectedDeviceId(next);
                  if (cameraOn) startCamera(next);
                }}
                className="min-h-[38px] min-w-[140px] flex-1 rounded-xl border border-[#2c313a] bg-[#111317] px-2.5 text-xs text-[#f4f6f8] outline-none focus:border-[#c8f135]"
              >
                {devices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Kamera ${i + 1}`}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Row 2: Live 3-Column Mission Stats */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-[#262a31] bg-[#111317] px-2.5 py-2">
              <div className="text-[10px] text-[#8b929e]">Piksel Api</div>
              <div className={`font-mono text-sm font-bold tabular-nums ${camFireNow ? "text-[#ef4444]" : "text-[#f4f6f8]"}`}>
                {firePixelCount} <span className="text-[10px] font-normal text-[#6c7380]">px</span>
              </div>
            </div>
            <div className="rounded-xl border border-[#262a31] bg-[#111317] px-2.5 py-2">
              <div className="text-[10px] text-[#8b929e]">Status Mobil</div>
              <div className="truncate font-mono text-xs font-bold text-[#c8f135]" title={robotState}>
                {robotMode} · {robotState}
              </div>
            </div>
            <div className="rounded-xl border border-[#262a31] bg-[#111317] px-2.5 py-2">
              <div className="text-[10px] text-[#8b929e]">Sensor &amp; Kipas</div>
              <div className={`font-mono text-xs font-bold ${fanOn ? "text-[#c8f135]" : robotFlameDetected ? "text-[#ef4444]" : "text-[#d4d8e0]"}`}>
                {fanOn ? "KIPAS ON" : robotFlameDetected ? "FLAME HIT" : "SIAGA"}
              </div>
            </div>
          </div>

          {/* Row 3: Toggles */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#262a31] bg-[#111317] px-3 py-2 text-xs text-[#d4d8e0]">
              <input
                type="checkbox"
                checked={autoStartEnabled}
                onChange={(e) => setAutoStartEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#c8f135]"
              />
              <span>Auto-Start mobil (AUTO)</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#262a31] bg-[#111317] px-3 py-2 text-xs text-[#d4d8e0]">
              <input
                type="checkbox"
                checked={useRoi}
                onChange={(e) => setUseRoi(e.target.checked)}
                className="h-4 w-4 accent-[#c8f135]"
              />
              <span>Fokus kotak ROI tengah</span>
            </label>
          </div>

          {/* Row 4: Sensitivity & Confirmation Sliders */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-[#262a31] bg-[#111317] px-3 py-2">
              <div className="mb-1 flex items-center justify-between text-xs">
                <label htmlFor="cvSens" className="text-[#d4d8e0]">
                  Sensitivitas Api
                </label>
                <span className="font-mono text-[#c8f135]">{sensitivity}%</span>
              </div>
              <input
                id="cvSens"
                type="range"
                min={10}
                max={100}
                step={5}
                value={sensitivity}
                onChange={(e) => setSensitivity(Number(e.target.value))}
                className="lime-slider"
              />
            </div>

            <div className="rounded-xl border border-[#262a31] bg-[#111317] px-3 py-2">
              <div className="mb-1 flex items-center justify-between text-xs">
                <label htmlFor="cvHold" className="text-[#d4d8e0]">
                  Konfirmasi Stabil
                </label>
                <span className="font-mono text-[#c8f135]">{holdSec.toFixed(1)} dtk</span>
              </div>
              <input
                id="cvHold"
                type="range"
                min={0.3}
                max={2.0}
                step={0.1}
                value={holdSec}
                onChange={(e) => setHoldSec(Number(e.target.value))}
                className="lime-slider"
              />
            </div>
          </div>

          {/* Row 5: Progress Trigger */}
          <div className="mt-auto rounded-xl border border-[#262a31] bg-[#111317] px-3 py-2">
            <div className="mb-1 flex items-center justify-between text-[11px] text-[#8b929e]">
              <span>Progres Trigger Auto-Start</span>
              <span className="font-mono text-[#c8f135]">{holdProgress}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#1e2127]">
              <div
                style={{ width: `${holdProgress}%` }}
                className={`h-full transition-all duration-100 ${
                  mission === "DISPATCHED" || mission === "EXTINGUISHED"
                    ? "bg-[#c8f135]"
                    : "bg-[#ef4444]"
                }`}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
