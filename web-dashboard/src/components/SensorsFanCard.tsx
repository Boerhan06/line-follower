"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import type { LineConfig, RobotTelemetry } from "@/types/robot";

interface SensorsFanCardProps {
  telemetry: RobotTelemetry;
  onFanChange: (on: boolean, pwm: number) => void;
  onLineConfigChange: (cfg: LineConfig) => void;
  onCalibrateLine: () => void;
  onToggleSimFlame: () => void;
}

export function SensorsFanCard({
  telemetry,
  onFanChange,
  onLineConfigChange,
  onCalibrateLine,
  onToggleSimFlame,
}: SensorsFanCardProps) {
  const [fanSlider, setFanSlider] = useState<number>(100);
  const [thrDraft, setThrDraft] = useState<number>(telemetry.lineThreshold ?? 550);
  const [draggingThr, setDraggingThr] = useState<boolean>(false);

  const isV17 = telemetry.firmware === "v17";
  const lineEnabled = telemetry.lineEnabled ?? true;
  const lineActiveLow = telemetry.lineActiveLow ?? true;
  const lineSensitivity = telemetry.lineSensitivity ?? 50;
  const lineThreshold = telemetry.lineThreshold ?? 550;
  const lineCalibrating = Boolean(telemetry.lineCalibrating);
  const lineMask: [number, number, number, number, number] = telemetry.lineMask ?? [1, 1, 1, 1, 1];
  const blackSensors = telemetry.lineSensors
    .map((v, i) => (v && lineMask[i] && lineEnabled ? `S${i + 1}` : null))
    .filter(Boolean) as string[];
  const blackCheckStatus = !lineEnabled
    ? { tone: "warn", text: "Sensor garis nonaktif — klik Aktif untuk menyalakan." }
    : blackSensors.length === 5
      ? { tone: "warn", text: "Semua 5 sensor terbaca HITAM! Cek polaritas (Hitam=Rendah/Tinggi) atau threshold." }
      : blackSensors.length > 0
        ? { tone: "ok", text: `Terdeteksi HITAM di: ${blackSensors.join(", ")} (Err ${telemetry.lineError >= 0 ? "+" : ""}${telemetry.lineError.toFixed(2)})` }
        : { tone: "idle", text: "Semua PUTIH — taruh sensor di atas garis hitam untuk cek kesesuaian." };

  useEffect(() => {
    if (!draggingThr) {
      setThrDraft(lineThreshold);
    }
  }, [lineThreshold, draggingThr]);

  function commitThreshold(val: number) {
    setDraggingThr(false);
    onLineConfigChange({
      enabled: lineEnabled,
      activeLow: lineActiveLow,
      mask: lineMask,
      sensitivity: lineSensitivity,
      threshold: val,
    });
  }

  function toggleChannel(idx: number) {
    const nextMask = [...lineMask] as [number, number, number, number, number];
    nextMask[idx] = nextMask[idx] ? 0 : 1;
    onLineConfigChange({
      enabled: lineEnabled,
      activeLow: lineActiveLow,
      mask: nextMask,
      sensitivity: lineSensitivity,
    });
  }

  return (
    <section
      className="flex h-full flex-col justify-between rounded-xl border border-[#262a31] bg-[#16181c] p-3.5 md:rounded-[22px] md:p-5"
      aria-labelledby="sensorsCardHeading"
    >
      <div className="mb-2.5 flex items-center justify-between md:mb-3">
        <h2 id="sensorsCardHeading" className="text-sm font-semibold text-[#f4f6f8] md:text-base md:font-bold">
          Sensor &amp; Kipas
        </h2>
        <span className="font-mono text-xs text-[#8b929e] tabular-nums">
          Err {telemetry.lineError >= 0 ? "+" : ""}
          {telemetry.lineError.toFixed(2)}
        </span>
      </div>

      {/* Interactive 5-Channel IR Strip (Click S1..S5 to enable/disable channel + live raw ADC) */}
      <div className="mb-2.5 grid grid-cols-5 gap-1.5 md:gap-2" role="group" aria-label="Kontrol 5 channel sensor garis">
        {telemetry.lineSensors.map((val, idx) => {
          const chEnabled = Boolean(lineMask[idx]) && lineEnabled;
          const active = Boolean(val) && chEnabled;
          const rawVal = telemetry.lineRaw?.[idx];
          return (
            <button
              key={idx}
              type="button"
              onClick={() => toggleChannel(idx)}
              aria-pressed={chEnabled}
              title={
                chEnabled
                  ? `S${idx + 1} aktif${rawVal !== undefined ? ` · ADC ${rawVal}` : ""} (klik untuk matikan)`
                  : `S${idx + 1} nonaktif (klik untuk aktifkan)`
              }
              className={`flex h-12 flex-col items-center justify-center rounded-xl border transition ${
                !chEnabled
                  ? "border-[#23272e] bg-[#111317] text-[#4b5260] line-through"
                  : active
                    ? "border-[#c8f135] bg-[#c8f135] text-[#0b0c0e]"
                    : "border-[#2a2e37] bg-[#1e2127] text-[#d4d8e0] hover:border-[#c8f135]"
              }`}
            >
              <span className="text-xs leading-tight font-bold">S{idx + 1}</span>
              <span
                className={`mt-0.5 font-mono text-[9px] leading-none tabular-nums ${
                  active ? "text-[#0b0c0e]/75 font-semibold" : "text-[#8b929e]"
                }`}
              >
                {rawVal !== undefined ? rawVal : "--"}
              </span>
              <span
                className={`mt-0.5 text-[8px] font-bold leading-none ${
                  active ? "text-[#0b0c0e]/85" : "text-[#6c7380]"
                }`}
              >
                {active ? "HITAM" : "PUTIH"}
              </span>
            </button>
          );
        })}
      </div>

      {/* Live Black-Line Check Status */}
      <div
        className={`mb-2.5 rounded-lg border px-2.5 py-2 text-[11px] leading-snug ${
          blackCheckStatus.tone === "ok"
            ? "border-[#c8f135]/40 bg-[#c8f135]/10 text-[#d9f968]"
            : blackCheckStatus.tone === "warn"
              ? "border-[#f59e0b]/50 bg-[#f59e0b]/10 text-[#fde68a]"
              : "border-[#262a31] bg-[#111317] text-[#9ca3af]"
        }`}
      >
        <div className="font-semibold">{blackCheckStatus.text}</div>
        {isV17 && telemetry.lineMin && telemetry.lineMax && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#9ca3af]">
            <span>{telemetry.lineCalibrated ? "Terkalibrasi:" : "Belum kalibrasi:"}</span>
            {telemetry.lineMin.map((mn, i) => {
              const mx = telemetry.lineMax?.[i] ?? 0;
              const ok = mx - mn >= 12;
              return (
                <span
                  key={i}
                  className={`rounded px-1 py-0.5 ${
                    ok ? "bg-[#c8f135]/15 text-[#c8f135]" : "bg-[#23272e] text-[#8b929e]"
                  }`}
                >
                  S{i + 1}:{mn}-{mx}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Compact Line Sensor Controls: Master ON/OFF, Polarity & Auto-Calibrate */}
      <div className="mb-3 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          aria-pressed={lineEnabled}
          onClick={() =>
            onLineConfigChange({
              enabled: !lineEnabled,
              activeLow: lineActiveLow,
              mask: lineMask,
              sensitivity: lineSensitivity,
            })
          }
          className={`min-h-[34px] rounded-lg border px-2 text-[11px] font-bold transition ${
            lineEnabled
              ? "border-[#c8f135]/50 bg-[#c8f135]/15 text-[#c8f135]"
              : "border-[#2c313a] bg-[#111317] text-[#8b929e] hover:text-white"
          }`}
        >
          {lineEnabled ? "Aktif" : "Mati"}
        </button>

        <button
          type="button"
          title="Ubah jika sensor di atas garis hitam terbaca putih"
          onClick={() =>
            onLineConfigChange({
              enabled: lineEnabled,
              activeLow: !lineActiveLow,
              mask: lineMask,
              sensitivity: lineSensitivity,
            })
          }
          className="min-h-[34px] rounded-lg border border-[#2c313a] bg-[#1e2127] px-1.5 text-[10px] font-semibold text-[#d4d8e0] transition hover:border-[#c8f135] hover:text-white"
        >
          {lineActiveLow ? "Hitam < Thr" : "Hitam > Thr"}
        </button>

        <motion.button
          whileTap={{ scale: 0.96 }}
          type="button"
          disabled={lineCalibrating}
          onClick={onCalibrateLine}
          className={`min-h-[34px] rounded-lg border px-2 text-[11px] font-bold transition ${
            lineCalibrating
              ? "border-[#c8f135] bg-[#c8f135] text-[#0b0c0e]"
              : "border-[#2c313a] bg-[#1e2127] text-[#c8f135] hover:border-[#c8f135]"
          }`}
        >
          {lineCalibrating ? "Geser Sensor..." : isV17 ? "Kalibrasi 6d" : "Kalibrasi"}
        </motion.button>
      </div>

      {/* Direct ADC Threshold (commits on release to avoid flooding ESP32 Wi-Fi) */}
      <div className="mb-4 flex items-center gap-2.5">
        <label htmlFor="lineThrRange" className="text-[11px] text-[#8b929e]">
          Ambang
        </label>
        <input
          id="lineThrRange"
          type="range"
          min={isV17 ? 0 : 100}
          max={isV17 ? 4095 : 3800}
          step={isV17 ? 10 : 25}
          value={thrDraft}
          onPointerDown={() => setDraggingThr(true)}
          onChange={(e) => setThrDraft(Number(e.target.value))}
          onPointerUp={() => commitThreshold(thrDraft)}
          onTouchEnd={() => commitThreshold(thrDraft)}
          onKeyUp={() => commitThreshold(thrDraft)}
          onBlur={() => draggingThr && commitThreshold(thrDraft)}
          className="lime-slider"
        />
        <span className="w-10 text-right font-mono text-xs text-[#c8f135] tabular-nums">
          {thrDraft}
        </span>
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
