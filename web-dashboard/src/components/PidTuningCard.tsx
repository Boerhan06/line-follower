"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import type { PidConfig } from "@/types/robot";

interface PidTuningCardProps {
  pid: PidConfig;
  baseSpeed: number;
  isSimulator: boolean;
  firmware?: string;
  onSave: (pid: PidConfig, baseSpeed: number) => Promise<boolean>;
}

interface PidPreset {
  id: string;
  label: string;
  kp: number;
  ki: number;
  kd: number;
  speed: number;
  tip: string;
}

const PID_PRESETS: PidPreset[] = [
  { id: "aman", label: "Aman", kp: 18, ki: 0, kd: 10, speed: 120, tip: "Tes awal & lantai licin (paling halus & hemat arus)" },
  { id: "seimbang", label: "Seimbang", kp: 22, ki: 0, kd: 12, speed: 145, tip: "Rekomendasi referensi: Kp 22, Kd 12 (stabil lurus & 90 derajat)" },
  { id: "tikungan", label: "Tikungan", kp: 28, ki: 0, kd: 16, speed: 135, tip: "Khusus tikungan siku 90 derajat / Angka 8 (anti-bablas)" },
  { id: "racing", label: "Racing", kp: 26, ki: 0, kd: 15, speed: 195, tip: "Kecepatan tinggi seperti BASE_SPEED 200 di referensi" },
];

const V17_PRESETS: PidPreset[] = [
  { id: "aman", label: "Aman", kp: 0.08, ki: 0, kd: 0.0, speed: 45, tip: "V17: speed 45%, Kp 0.08 (halus untuk tes awal)" },
  { id: "seimbang", label: "Seimbang", kp: 0.12, ki: 0, kd: 0.0, speed: 55, tip: "V17 default: speed 55%, Kp 0.12" },
  { id: "tikungan", label: "Tikungan", kp: 0.18, ki: 0, kd: 0.02, speed: 50, tip: "V17: belokan tajam dengan Kd 0.02" },
  { id: "racing", label: "Racing", kp: 0.24, ki: 0, kd: 0.03, speed: 75, tip: "V17: kecepatan tinggi 75%" },
];

export function PidTuningCard({ pid, baseSpeed, isSimulator, firmware, onSave }: PidTuningCardProps) {
  const isV17 = firmware === "v17";
  const presets = isV17 ? V17_PRESETS : PID_PRESETS;
  const [kp, setKp] = useState(pid.kp);
  const [ki, setKi] = useState(pid.ki);
  const [kd, setKd] = useState(pid.kd);
  const [speed, setSpeed] = useState(baseSpeed);
  const [syncedKey, setSyncedKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [statusText, setStatusText] = useState<string>("");

  useEffect(() => {
    const targetKey = `${isSimulator ? "sim" : firmware || "std"}`;
    if (syncedKey !== targetKey) {
      setKp(pid.kp);
      setKi(pid.ki);
      setKd(pid.kd);
      setSpeed(baseSpeed);
      setSyncedKey(targetKey);
    }
  }, [pid, baseSpeed, isSimulator, firmware, syncedKey]);

  async function applyPreset(p: PidPreset) {
    setKp(p.kp);
    setKi(p.ki);
    setKd(p.kd);
    setSpeed(p.speed);
    setSaving(true);
    setStatusText("");
    const ok = await onSave({ kp: p.kp, ki: p.ki, kd: p.kd }, p.speed);
    setSaving(false);
    setStatusText(ok ? p.label : "Gagal");
    setTimeout(() => setStatusText(""), 2000);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusText("");
    const ok = await onSave({ kp, ki, kd }, speed);
    setSaving(false);
    setStatusText(ok ? "Tersimpan" : "Gagal");
    setTimeout(() => setStatusText(""), 2200);
  }

  return (
    <section
      className="rounded-xl border border-[#262a31] bg-[#16181c] p-3.5 md:rounded-[22px] md:p-5"
      aria-labelledby="pidCardHeading"
    >
      <div className="mb-3 flex items-center justify-between gap-2 md:mb-3.5">
        <h2 id="pidCardHeading" className="text-sm font-semibold text-[#f4f6f8] md:text-base md:font-bold">
          Tuning PID
        </h2>
        <span className="rounded-lg bg-[#1e2127] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#c8f135]">
          {isSimulator ? "Sim" : "Flash"}
        </span>
      </div>

      {/* 1-Click PD/PID Presets */}
      <div className="mb-3 grid grid-cols-2 gap-1.5 md:mb-4 md:gap-2" role="group" aria-label="Preset PID">
        {presets.map((p) => {
          const isActive =
            Math.abs(kp - p.kp) < 0.1 &&
            Math.abs(ki - p.ki) < 0.01 &&
            Math.abs(kd - p.kd) < 0.1 &&
            speed === p.speed;
          return (
            <button
              key={p.id}
              type="button"
              title={p.tip}
              disabled={saving}
              onClick={() => applyPreset(p)}
              aria-pressed={isActive}
              className={`min-h-[40px] rounded-lg border px-2 text-xs font-bold transition md:min-h-[32px] md:text-[11px] ${
                isActive
                  ? "border-[#c8f135] bg-[#c8f135] text-[#0b0c0e]"
                  : "border-[#2c313a] bg-[#1e2127] text-[#d4d8e0] hover:border-[#c8f135] hover:text-white"
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5 md:space-y-3.5">
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="kpSlider" title="Proportional: ketajaman koreksi belok" className="font-semibold text-[#d4d8e0]">
              Kp
            </label>
            <span className="font-mono text-[#c8f135] tabular-nums">{kp.toFixed(isV17 ? 2 : 1)}</span>
          </div>
          <input
            id="kpSlider"
            type="range"
            min={0}
            max={isV17 ? 2.0 : 120}
            step={isV17 ? 0.01 : 0.5}
            value={kp}
            onChange={(e) => setKp(Number(e.target.value))}
            className="lime-slider"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="kiSlider" title="Integral: koreksi akumulasi error" className="font-semibold text-[#d4d8e0]">
              Ki
            </label>
            <span className="font-mono text-[#c8f135] tabular-nums">{ki.toFixed(2)}</span>
          </div>
          <input
            id="kiSlider"
            type="range"
            min={0}
            max={10}
            step={0.05}
            value={ki}
            onChange={(e) => setKi(Number(e.target.value))}
            className="lime-slider"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="kdSlider" title="Derivative: peredam goyang / osilasi" className="font-semibold text-[#d4d8e0]">
              Kd
            </label>
            <span className="font-mono text-[#c8f135] tabular-nums">{kd.toFixed(isV17 ? 2 : 1)}</span>
          </div>
          <input
            id="kdSlider"
            type="range"
            min={0}
            max={isV17 ? 0.25 : 100}
            step={isV17 ? 0.01 : 0.5}
            value={kd}
            onChange={(e) => setKd(Number(e.target.value))}
            className="lime-slider"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="baseSpdSlider" className="font-semibold text-[#d4d8e0]">
              {isV17 ? "Speed AUTO" : "Base PWM"}
            </label>
            <span className="font-mono text-[#f4f6f8] tabular-nums">
              {speed}{isV17 ? "%" : ""}
            </span>
          </div>
          <input
            id="baseSpdSlider"
            type="range"
            min={isV17 ? 15 : 50}
            max={isV17 ? 100 : 230}
            step={isV17 ? 1 : 5}
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="lime-slider"
          />
        </div>

        <div className="flex items-center gap-3 pt-1">
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="submit"
            disabled={saving}
            className="min-h-[40px] flex-1 rounded-xl bg-[#c8f135] px-4 text-xs font-bold text-[#0b0c0e] transition hover:bg-[#d8fa5c] disabled:opacity-60"
          >
            {saving ? "Menyimpan..." : "Simpan PID"}
          </motion.button>
          {statusText && (
            <span className="font-mono text-xs font-semibold text-[#c8f135]" role="status">
              {statusText}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
