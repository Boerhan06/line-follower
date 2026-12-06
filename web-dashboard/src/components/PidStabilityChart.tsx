"use client";

import { useEffect, useRef, useState } from "react";
import type { RobotTelemetry } from "@/types/robot";

interface PidStabilityChartProps {
  telemetry: RobotTelemetry;
}

interface Sample {
  error: number;      // -2.5 .. +2.5
  correction: number; // normalized (leftPwm - rightPwm) / 255 -> -2 .. +2
}

const MAX_SAMPLES = 120;

export function PidStabilityChart({ telemetry }: PidStabilityChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [samples, setSamples] = useState<Sample[]>([]);

  useEffect(() => {
    const corrNorm = Math.max(-2, Math.min(2, (telemetry.leftPwm - telemetry.rightPwm) / 255));
    setSamples((prev) => {
      const next = [...prev, { error: telemetry.lineError, correction: corrNorm }];
      return next.length > MAX_SAMPLES ? next.slice(next.length - MAX_SAMPLES) : next;
    });
  }, [telemetry.uptimeMs, telemetry.lineError, telemetry.leftPwm, telemetry.rightPwm]);

  // Rolling Mean Absolute Error (last 30 samples) for real stability classification
  const recent = samples.slice(-30);
  const mae =
    recent.length > 0
      ? recent.reduce((acc, s) => acc + Math.abs(s.error), 0) / recent.length
      : 0;

  const stability =
    mae < 1.2
      ? { label: "Stabil", cls: "bg-[#c8f135]/15 text-[#c8f135] border-[#c8f135]/40" }
      : mae < 3.0
        ? { label: "Koreksi", cls: "bg-[#22d3ee]/15 text-[#22d3ee] border-[#22d3ee]/40" }
        : { label: "Osilasi", cls: "bg-[#ef4444]/15 text-[#fecaca] border-[#ef4444]/50" };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 170;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const padLeft = 36;
    const padRight = 12;
    const padTop = 14;
    const padBottom = 14;
    const plotW = w - padLeft - padRight;
    const plotH = h - padTop - padBottom;

    // Background
    ctx.fillStyle = "#111317";
    ctx.fillRect(0, 0, w, h);

    const yFor = (val: number) => {
      const clamped = Math.max(-6, Math.min(6, val));
      return padTop + ((6 - clamped) / 12) * plotH;
    };

    // Safe stability zone (-1.0 .. +1.0)
    const yTopBand = yFor(1.0);
    const yBotBand = yFor(-1.0);
    ctx.fillStyle = "rgba(200, 241, 53, 0.06)";
    ctx.fillRect(padLeft, yTopBand, plotW, yBotBand - yTopBand);

    // Horizontal reference lines (+6, 0, -6)
    const ticks = [6, 0, -6];
    ctx.font = "11px Consolas, ui-monospace, monospace";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    ticks.forEach((v) => {
      const y = yFor(v);
      ctx.strokeStyle = v === 0 ? "rgba(244, 246, 248, 0.25)" : "#1f232b";
      ctx.lineWidth = v === 0 ? 1.2 : 1;
      ctx.setLineDash(v === 0 ? [5, 5] : []);
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(w - padRight, y);
      ctx.stroke();

      ctx.fillStyle = "#8b929e";
      ctx.fillText(v > 0 ? `+${v}` : `${v}`, padLeft - 8, y);
    });
    ctx.setLineDash([]);

    if (samples.length < 2) return;

    const drawSeries = (getter: (s: Sample) => number, color: string, lineWidth: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let i = 0; i < samples.length; i++) {
        const x = padLeft + (i / (MAX_SAMPLES - 1)) * plotW;
        const y = yFor(getter(samples[i]));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    // Motor correction curve (Cyan, scaled to +-6 range)
    drawSeries((s) => s.correction * 3, "#22d3ee", 1.8);
    // Line error curve (Electric Lime)
    drawSeries((s) => s.error, "#c8f135", 2.4);
  }, [samples]);

  return (
    <section
      className="mt-3 rounded-xl border border-[#262a31] bg-[#16181c] p-3.5 md:mt-5 md:rounded-[22px] md:p-5"
      aria-labelledby="pidChartHeading"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 md:mb-3.5 md:gap-3">
        <div className="flex items-center gap-2 md:gap-3">
          <h2 id="pidChartHeading" className="text-sm font-semibold text-[#f4f6f8] md:text-base md:font-bold">
            Stabilitas PID
          </h2>
          <span
            className={`rounded-lg border px-2.5 py-0.5 text-[11px] font-bold ${stability.cls}`}
          >
            {stability.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-mono text-[#d4d8e0] tabular-nums">
            Err {telemetry.lineError >= 0 ? "+" : ""}
            {telemetry.lineError.toFixed(2)}
          </span>
          <span className="font-mono text-[#8b929e] tabular-nums">
            MAE {mae.toFixed(2)}
          </span>
          <button
            type="button"
            onClick={() => setSamples([])}
            className="min-h-[32px] rounded-lg border border-[#2c313a] bg-[#1e2127] px-3 text-xs font-semibold text-[#d4d8e0] transition hover:border-[#c8f135] hover:text-white"
          >
            Reset
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#23272e]">
        <canvas
          ref={canvasRef}
          className="block h-[165px] w-full"
          aria-label="Grafik real-time error garis dan koreksi motor PID"
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8b929e]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#c8f135]" aria-hidden="true" />
            Error Garis
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#22d3ee]" aria-hidden="true" />
            Koreksi Motor
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-sm bg-[#c8f135]/25" aria-hidden="true" />
            Zona Stabil (±1.0)
          </span>
        </div>
        <span className="font-mono tabular-nums">
          Kp {telemetry.pid.kp.toFixed(1)} · Ki {telemetry.pid.ki.toFixed(2)} · Kd{" "}
          {telemetry.pid.kd.toFixed(1)}
        </span>
      </div>
    </section>
  );
}
