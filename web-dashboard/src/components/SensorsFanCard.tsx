"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import type { RobotTelemetry } from "@/types/robot";

interface SensorsFanCardProps {
  telemetry: RobotTelemetry;
  onFanChange: (on: boolean, pwm: number) => void;
  onToggleSimFlame: () => void;
}

export function SensorsFanCard({
  telemetry,
  onFanChange,
  onToggleSimFlame,
}: SensorsFanCardProps) {
  const [fanSlider, setFanSlider] = useState<number>(100);

  return (
    <section
      className="rounded-[22px] border border-[#262a31] bg-[#16181c] p-5"
      aria-labelledby="sensorsCardHeading"
    >
      <div className="mb-3.5 flex items-center justify-between">
        <h2 id="sensorsCardHeading" className="text-base font-bold text-[#f4f6f8]">
          Sensor &amp; Kipas
        </h2>
        <span className="font-mono text-xs text-[#8b929e] tabular-nums">
          Err {telemetry.lineError >= 0 ? "+" : ""}
          {telemetry.lineError.toFixed(2)}
        </span>
      </div>

      {/* 5-Channel IR Strip */}
      <div className="mb-4 grid grid-cols-5 gap-2" aria-label="Indikator 5 sensor garis IR">
        {telemetry.lineSensors.map((val, idx) => {
          const active = Boolean(val);
          return (
            <div
              key={idx}
              className={`flex h-10 items-center justify-center rounded-xl border text-xs font-bold transition ${
                active
                  ? "border-[#c8f135] bg-[#c8f135] text-[#0b0c0e]"
                  : "border-[#2a2e37] bg-[#1e2127] text-[#8b929e]"
              }`}
            >
              S{idx + 1}
            </div>
          );
        })}
      </div>

      {/* Flame Status Row */}
      <div
        className={`mb-3.5 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
          telemetry.flameDetected
            ? "border-[#ef4444] bg-[#ef4444]/15 text-[#fecaca]"
            : "border-[#262a31] bg-[#1e2127] text-[#d4d8e0]"
        }`}
      >
        <div className="flex items-center gap-2">
          <span className="text-xs text-[#8b929e]">Api</span>
          <span
            className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
              telemetry.flameDetected
                ? "bg-[#ef4444] text-white"
                : "bg-[#262a31] text-[#d4d8e0]"
            }`}
          >
            {telemetry.flameDetected ? "Terdeteksi" : "Aman"}
          </span>
        </div>

        {telemetry.isSimulator && (
          <button
            type="button"
            onClick={onToggleSimFlame}
            className="min-h-[32px] rounded-lg border border-[#323742] bg-[#16181c] px-2.5 text-[11px] font-semibold text-white hover:border-[#ef4444]"
          >
            {telemetry.flameDetected ? "Padamkan" : "Uji Api"}
          </button>
        )}
      </div>

      {/* MOSFET Fan Control */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#f4f6f8]">Kipas</span>
            <span className="rounded-md bg-[#1e2127] px-2 py-0.5 font-mono text-[11px] text-[#8b929e] tabular-nums">
              {telemetry.fanOn ? `${telemetry.fanPwm}%` : "Mati"}
            </span>
          </div>
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            aria-pressed={telemetry.fanOn}
            onClick={() => onFanChange(!telemetry.fanOn, fanSlider)}
            className={`min-h-[36px] rounded-xl px-3.5 text-xs font-bold transition ${
              telemetry.fanOn
                ? "bg-[#c8f135] text-[#0b0c0e]"
                : "border border-[#2e333d] bg-[#1e2127] text-[#d4d8e0] hover:border-[#c8f135]"
            }`}
          >
            {telemetry.fanOn ? "Matikan" : "Nyalakan"}
          </motion.button>
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="fanPwmRange" className="text-[11px] text-[#8b929e]">
            Daya
          </label>
          <input
            id="fanPwmRange"
            type="range"
            min={25}
            max={100}
            step={5}
            value={fanSlider}
            onChange={(e) => {
              const v = Number(e.target.value);
              setFanSlider(v);
              if (telemetry.fanOn) onFanChange(true, v);
            }}
            className="lime-slider"
          />
          <span className="w-9 text-right font-mono text-xs text-[#f4f6f8] tabular-nums">
            {fanSlider}%
          </span>
        </div>
      </div>
    </section>
  );
}
