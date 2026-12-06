"use client";

import { useEffect, useRef, useState } from "react";
import type { RobotTelemetry } from "@/types/robot";

interface TelemetryChartsGridProps {
  telemetry: RobotTelemetry;
  latencyMs: number;
}

interface TelemetrySample {
  leftPwm: number;
  rightPwm: number;
  speedCmS: number;
  latencyMs: number;
}

const MAX_POINTS = 90;

function drawGridLines(
  ctx: CanvasRenderingContext2D,
  padLeft: number,
  padRight: number,
  w: number,
  ticks: { label: string; y: number; dashed?: boolean }[]
) {
  ctx.font = "10px Consolas, ui-monospace, monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  ticks.forEach((t) => {
    ctx.strokeStyle = t.dashed ? "rgba(244, 246, 248, 0.22)" : "#1f232b";
    ctx.lineWidth = 1;
    ctx.setLineDash(t.dashed ? [4, 4] : []);
    ctx.beginPath();
    ctx.moveTo(padLeft, t.y);
    ctx.lineTo(w - padRight, t.y);
    ctx.stroke();

    ctx.fillStyle = "#8b929e";
    ctx.fillText(t.label, padLeft - 6, t.y);
  });
  ctx.setLineDash([]);
}

export function TelemetryChartsGrid({ telemetry, latencyMs }: TelemetryChartsGridProps) {
  const [samples, setSamples] = useState<TelemetrySample[]>([]);
  const motorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const speedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const latencyCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const curAvgPwm = (Math.abs(telemetry.leftPwm) + Math.abs(telemetry.rightPwm)) / 2;
  const curSpeedCmS = Math.round((curAvgPwm / 255) * 65);

  useEffect(() => {
    setSamples((prev) => {
      const next = [
        ...prev,
        {
          leftPwm: telemetry.leftPwm,
          rightPwm: telemetry.rightPwm,
          speedCmS: curSpeedCmS,
          latencyMs,
        },
      ];
      return next.length > MAX_POINTS ? next.slice(next.length - MAX_POINTS) : next;
    });
  }, [telemetry.uptimeMs, telemetry.leftPwm, telemetry.rightPwm, curSpeedCmS, latencyMs]);

  const peakSpeed = samples.reduce((m, s) => Math.max(m, s.speedCmS), 0);
  const avgLatency =
    samples.length > 0
      ? Math.round(samples.slice(-20).reduce((a, s) => a + s.latencyMs, 0) / Math.min(20, samples.length))
      : latencyMs;

  const latencyBadge =
    latencyMs < 40
      ? { label: "Cepat", cls: "bg-[#c8f135]/15 text-[#c8f135] border-[#c8f135]/40" }
      : latencyMs < 150
        ? { label: "Sedang", cls: "bg-[#22d3ee]/15 text-[#22d3ee] border-[#22d3ee]/40" }
        : { label: "Lambat", cls: "bg-[#ef4444]/15 text-[#fecaca] border-[#ef4444]/50" };

  // 1. Motor Left vs Right PWM Chart
  useEffect(() => {
    const canvas = motorCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 135;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#111317";
    ctx.fillRect(0, 0, w, h);

    const padLeft = 34;
    const padRight = 10;
    const padTop = 12;
    const padBottom = 12;
    const plotW = w - padLeft - padRight;
    const plotH = h - padTop - padBottom;
    const yFor = (v: number) => padTop + ((255 - Math.max(-255, Math.min(255, v))) / 510) * plotH;

    drawGridLines(ctx, padLeft, padRight, w, [
      { label: "255", y: yFor(255) },
      { label: "0", y: yFor(0), dashed: true },
      { label: "-255", y: yFor(-255) },
    ]);

    if (samples.length < 2) return;

    const drawLine = (getter: (s: TelemetrySample) => number, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (let i = 0; i < samples.length; i++) {
        const x = padLeft + (i / (MAX_POINTS - 1)) * plotW;
        const y = yFor(getter(samples[i]));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    drawLine((s) => s.rightPwm, "#22d3ee");
    drawLine((s) => s.leftPwm, "#c8f135");
  }, [samples]);

  // 2. Speed Trend Chart (cm/s)
  useEffect(() => {
    const canvas = speedCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 135;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#111317";
    ctx.fillRect(0, 0, w, h);

    const padLeft = 30;
    const padRight = 10;
    const padTop = 12;
    const padBottom = 12;
    const plotW = w - padLeft - padRight;
    const plotH = h - padTop - padBottom;
    const yFor = (v: number) => padTop + ((70 - Math.max(0, Math.min(70, v))) / 70) * plotH;

    drawGridLines(ctx, padLeft, padRight, w, [
      { label: "70", y: yFor(70) },
      { label: "35", y: yFor(35), dashed: true },
      { label: "0", y: yFor(0) },
    ]);

    if (samples.length < 2) return;

    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const x = padLeft + (i / (MAX_POINTS - 1)) * plotW;
      const y = yFor(samples[i].speedCmS);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "#c8f135";
    ctx.lineWidth = 2.2;
    ctx.lineJoin = "round";
    ctx.stroke();

    // Subtle lime area fill
    const lastX = padLeft + ((samples.length - 1) / (MAX_POINTS - 1)) * plotW;
    ctx.lineTo(lastX, yFor(0));
    ctx.lineTo(padLeft, yFor(0));
    ctx.closePath();
    ctx.fillStyle = "rgba(200, 241, 53, 0.12)";
    ctx.fill();
  }, [samples]);

  // 3. Wi-Fi Latency Chart (ms)
  useEffect(() => {
    const canvas = latencyCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 135;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#111317";
    ctx.fillRect(0, 0, w, h);

    const padLeft = 34;
    const padRight = 10;
    const padTop = 12;
    const padBottom = 12;
    const plotW = w - padLeft - padRight;
    const plotH = h - padTop - padBottom;
    const maxMs = Math.max(50, ...samples.map((s) => s.latencyMs));
    const yFor = (v: number) => padTop + ((maxMs - Math.max(0, Math.min(maxMs, v))) / maxMs) * plotH;

    drawGridLines(ctx, padLeft, padRight, w, [
      { label: `${Math.round(maxMs)}`, y: yFor(maxMs) },
      { label: `${Math.round(maxMs / 2)}`, y: yFor(maxMs / 2), dashed: true },
      { label: "0", y: yFor(0) },
    ]);

    if (samples.length < 2) return;

    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const x = padLeft + (i / (MAX_POINTS - 1)) * plotW;
      const y = yFor(samples[i].latencyMs);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "#22d3ee";
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.stroke();

    const lastX = padLeft + ((samples.length - 1) / (MAX_POINTS - 1)) * plotW;
    ctx.lineTo(lastX, yFor(0));
    ctx.lineTo(padLeft, yFor(0));
    ctx.closePath();
    ctx.fillStyle = "rgba(34, 211, 238, 0.12)";
    ctx.fill();
  }, [samples]);

  return (
    <div className="-mx-3 mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-1 md:mx-0 md:mt-5 md:grid md:grid-cols-3 md:gap-5 md:overflow-visible md:px-0 md:pb-0">
      {/* Card 1: Motor Kiri vs Kanan */}
      <section
        className="w-[84vw] shrink-0 snap-start rounded-xl border border-[#262a31] bg-[#16181c] p-3.5 md:w-auto md:rounded-[22px] md:p-5"
        aria-labelledby="motorChartHeading"
      >
        <div className="mb-2.5 flex items-center justify-between gap-2 md:mb-3">
          <h2 id="motorChartHeading" className="text-sm font-semibold text-[#f4f6f8] md:font-bold">
            Motor Kiri vs Kanan
          </h2>
          <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
            <span className="text-[#c8f135]">L {telemetry.leftPwm}</span>
            <span className="text-[#22d3ee]">R {telemetry.rightPwm}</span>
          </div>
        </div>
        <div className="overflow-hidden rounded-xl border border-[#23272e]">
          <canvas ref={motorCanvasRef} className="block h-[120px] w-full md:h-[135px]" aria-label="Grafik PWM motor kiri dan kanan" />
        </div>
        <div className="mt-2 flex items-center gap-4 text-[11px] text-[#8b929e] md:mt-2.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#c8f135]" aria-hidden="true" />
            Kiri
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#22d3ee]" aria-hidden="true" />
            Kanan
          </span>
        </div>
      </section>

      {/* Card 2: Tren Kecepatan */}
      <section
        className="w-[84vw] shrink-0 snap-start rounded-xl border border-[#262a31] bg-[#16181c] p-3.5 md:w-auto md:rounded-[22px] md:p-5"
        aria-labelledby="speedChartHeading"
      >
        <div className="mb-2.5 flex items-center justify-between gap-2 md:mb-3">
          <h2 id="speedChartHeading" className="text-sm font-semibold text-[#f4f6f8] md:font-bold">
            Tren Kecepatan
          </h2>
          <span className="font-mono text-xs font-bold text-[#c8f135] tabular-nums">
            {curSpeedCmS} cm/s
          </span>
        </div>
        <div className="overflow-hidden rounded-xl border border-[#23272e]">
          <canvas ref={speedCanvasRef} className="block h-[120px] w-full md:h-[135px]" aria-label="Grafik tren kecepatan mobil" />
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-[#8b929e] md:mt-2.5">
          <span>Estimasi N20</span>
          <span className="font-mono tabular-nums">Puncak {peakSpeed} cm/s</span>
        </div>
      </section>

      {/* Card 3: Latensi Wi-Fi */}
      <section
        className="w-[84vw] shrink-0 snap-start rounded-xl border border-[#262a31] bg-[#16181c] p-3.5 md:w-auto md:rounded-[22px] md:p-5"
        aria-labelledby="latencyChartHeading"
      >
        <div className="mb-2.5 flex items-center justify-between gap-2 md:mb-3">
          <h2 id="latencyChartHeading" className="text-sm font-semibold text-[#f4f6f8] md:font-bold">
            Latensi Wi-Fi
          </h2>
          <span className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold ${latencyBadge.cls}`}>
            {latencyBadge.label}
          </span>
        </div>
        <div className="overflow-hidden rounded-xl border border-[#23272e]">
          <canvas ref={latencyCanvasRef} className="block h-[120px] w-full md:h-[135px]" aria-label="Grafik latensi koneksi Wi-Fi" />
        </div>
        <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-[#8b929e] tabular-nums md:mt-2.5">
          <span>Saat ini {latencyMs} ms</span>
          <span>Rata-rata {avgLatency} ms</span>
        </div>
      </section>
    </div>
  );
}
