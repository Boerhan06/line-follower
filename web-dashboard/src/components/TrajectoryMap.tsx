"use client";

import { useEffect, useRef, useState } from "react";
import type { RobotTelemetry, TrackPreset, TrailPoint } from "@/types/robot";
import { getTrackPoints } from "@/lib/trackMath";

interface TrajectoryMapProps {
  telemetry: RobotTelemetry;
  trail: TrailPoint[];
  heading: number;
  preset: TrackPreset;
  onPresetChange: (preset: TrackPreset) => void;
  distanceMeters: number;
  runSeconds: number;
  onReset: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function TrajectoryMap({
  telemetry,
  trail,
  heading,
  preset,
  onPresetChange,
  distanceMeters,
  runSeconds,
  onReset,
}: TrajectoryMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState<number>(65); // pixels per meter

  // Normalized compass angle in degrees (0 deg = straight up / North)
  const headingDeg = Math.round((((heading + Math.PI / 2) * 180) / Math.PI % 360 + 360) % 360);

  // Determine navigation direction hint
  const directionLabel = telemetry.flameDetected
    ? "Api"
    : telemetry.leftPwm === 0 && telemetry.rightPwm === 0
      ? "Berhenti"
      : telemetry.leftPwm - telemetry.rightPwm > 35
        ? "Belok Kanan"
        : telemetry.rightPwm - telemetry.leftPwm > 35
          ? "Belok Kiri"
          : telemetry.leftPwm < 0 && telemetry.rightPwm < 0
            ? "Mundur"
            : "Lurus";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 300;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Dark map surface
    ctx.fillStyle = "#121417";
    ctx.fillRect(0, 0, w, h);

    const latest = trail[trail.length - 1] || { x: 0, y: 0, heading: -Math.PI / 2 };
    const cx = w * 0.5;
    const cy = h * 0.52;

    const trackCenterX = 0;
    const trackCenterY = preset === "OVAL" ? -0.9 : preset === "FIGURE8" ? -0.5 : latest.y;
    const followRobot =
      preset === "NONE" ||
      Math.hypot(latest.x - trackCenterX, latest.y - trackCenterY) >= 3.0;
    const camX = followRobot ? latest.x : trackCenterX;
    const camY = followRobot ? latest.y : trackCenterY;

    // Subtle coordinate grid moving with camera pose
    const stepPx = zoom * 0.5;
    ctx.strokeStyle = "#1f232a";
    ctx.lineWidth = 1;
    const offsetX = ((-camX * zoom) % stepPx + stepPx) % stepPx;
    const offsetY = ((-camY * zoom) % stepPx + stepPx) % stepPx;

    for (let x = offsetX; x < w; x += stepPx) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = offsetY; y < h; y += stepPx) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const toScreen = (wx: number, wy: number) => ({
      sx: cx + (wx - camX) * zoom,
      sy: cy + (wy - camY) * zoom,
    });

    // Optional reference track overlay (identik 100% dengan fisika simulator)
    const refPts = getTrackPoints(preset);
    if (refPts.length > 1) {
      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
      ctx.lineWidth = 10;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      for (let i = 0; i < refPts.length; i++) {
        const { sx, sy } = toScreen(refPts[i].x, refPts[i].y);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // Origin marker
    const origin = toScreen(0, 0);
    ctx.fillStyle = "#525866";
    ctx.beginPath();
    ctx.arc(origin.sx, origin.sy, 4, 0, Math.PI * 2);
    ctx.fill();

    // Dead-reckoning trail segments colored by severity
    if (trail.length > 1) {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 1; i < trail.length; i++) {
        const p0 = toScreen(trail[i - 1].x, trail[i - 1].y);
        const p1 = toScreen(trail[i].x, trail[i].y);
        ctx.strokeStyle =
          trail[i].severity === "alert"
            ? "#ef4444"
            : trail[i].severity === "turn"
              ? "#22d3ee"
              : "#c8f135";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.stroke();
      }
    }

    // Live robot glowing puck + directional arrow
    const robotPos = toScreen(latest.x, latest.y);
    ctx.save();
    ctx.translate(robotPos.sx, robotPos.sy);

    ctx.fillStyle = telemetry.flameDetected
      ? "rgba(239, 68, 68, 0.28)"
      : "rgba(200, 241, 53, 0.25)";
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = telemetry.flameDetected ? "#ef4444" : "#c8f135";
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(heading + Math.PI / 2);
    ctx.fillStyle = "#0b0c0e";
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(5, 5.5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [trail, heading, preset, zoom, telemetry.flameDetected]);

  return (
    <section
      className="flex h-full flex-col overflow-hidden rounded-xl border border-[#262a31] bg-[#16181c] md:rounded-[22px]"
      aria-labelledby="trajectoryHeading"
    >
      {/* Top Route Header */}
      <div className="flex items-center justify-between gap-2.5 border-b border-[#23272e] px-3.5 py-3 md:gap-3 md:px-5 md:py-4">
        <div className="flex items-center gap-2.5 md:gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1e2127] text-[#c8f135] md:h-10 md:w-10">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M9 18V7a2 2 0 0 1 2-2h7" />
              <path d="m14 9 4-4-4-4" />
            </svg>
          </div>
          <div>
            <h2 id="trajectoryHeading" className="text-lg font-bold tracking-tight tabular-nums md:text-xl">
              {distanceMeters.toFixed(2)} m
            </h2>
            <p className="text-xs text-[#8b929e] tabular-nums">
              {directionLabel} · {headingDeg}°
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onReset}
          className="min-h-[40px] rounded-lg border border-[#2c313a] bg-[#1e2127] px-3 text-xs font-semibold text-[#d4d8e0] transition hover:border-[#c8f135] hover:text-white md:min-h-[36px]"
        >
          Reset
        </button>
      </div>

      {/* Live Canvas Map */}
      <div className="relative min-h-[210px] flex-1 md:min-h-[290px]">
        <canvas ref={canvasRef} className="h-full w-full block" />

        {/* Overlay Preset & Zoom Controls */}
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          {(["OVAL", "FIGURE8", "NONE"] as TrackPreset[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onPresetChange(p)}
              aria-pressed={preset === p}
              className={`min-h-[30px] rounded-md px-2.5 text-[11px] font-semibold transition ${
                preset === p
                  ? "bg-[#c8f135] text-[#0b0c0e]"
                  : "border border-[#2c313a] bg-[#16181c]/90 text-[#9ca3af] hover:text-white"
              }`}
            >
              {p === "OVAL" ? "Oval" : p === "FIGURE8" ? "Angka 8" : "Bebas"}
            </button>
          ))}
        </div>

        <div className="absolute right-3 bottom-3 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(130, z + 15))}
            aria-label="Perbesar peta"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#2c313a] bg-[#16181c]/90 text-sm font-bold text-white hover:border-[#c8f135]"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(25, z - 15))}
            aria-label="Perkecil peta"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#2c313a] bg-[#16181c]/90 text-sm font-bold text-white hover:border-[#c8f135]"
          >
            -
          </button>
        </div>
      </div>

      {/* Bottom Summary Strip */}
      <div className="flex items-center justify-between border-t border-[#23272e] px-5 py-3.5 text-[11px] text-[#8b929e]">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#c8f135]" aria-hidden="true" />
            Stabil
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#22d3ee]" aria-hidden="true" />
            Koreksi
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#ef4444]" aria-hidden="true" />
            Rem/Api
          </span>
        </div>
        <span className="font-mono text-xs text-[#f4f6f8] tabular-nums">{formatDuration(runSeconds)}</span>
      </div>
    </section>
  );
}
