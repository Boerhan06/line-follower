"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import type { PidConfig } from "@/types/robot";

interface PidTuningCardProps {
  pid: PidConfig;
  baseSpeed: number;
  isSimulator: boolean;
  onSave: (pid: PidConfig, baseSpeed: number) => Promise<boolean>;
}

export function PidTuningCard({ pid, baseSpeed, isSimulator, onSave }: PidTuningCardProps) {
  const [kp, setKp] = useState(pid.kp);
  const [ki, setKi] = useState(pid.ki);
  const [kd, setKd] = useState(pid.kd);
  const [speed, setSpeed] = useState(baseSpeed);
  const [synced, setSynced] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusText, setStatusText] = useState<string>("");

  useEffect(() => {
    if (!synced) {
      setKp(pid.kp);
      setKi(pid.ki);
      setKd(pid.kd);
      setSpeed(baseSpeed);
      setSynced(true);
    }
  }, [pid, baseSpeed, synced]);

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
      className="rounded-[22px] border border-[#262a31] bg-[#16181c] p-5"
      aria-labelledby="pidCardHeading"
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 id="pidCardHeading" className="text-base font-bold text-[#f4f6f8]">
          Tuning PID
        </h2>
        <span className="rounded-lg bg-[#1e2127] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#c8f135]">
          {isSimulator ? "Sim" : "Flash"}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="kpSlider" title="Proportional: ketajaman koreksi belok" className="font-semibold text-[#d4d8e0]">
              Kp
            </label>
            <span className="font-mono text-[#c8f135] tabular-nums">{kp.toFixed(1)}</span>
          </div>
          <input
            id="kpSlider"
            type="range"
            min={0}
            max={120}
            step={0.5}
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
            <span className="font-mono text-[#c8f135] tabular-nums">{kd.toFixed(1)}</span>
          </div>
          <input
            id="kdSlider"
            type="range"
            min={0}
            max={100}
            step={0.5}
            value={kd}
            onChange={(e) => setKd(Number(e.target.value))}
            className="lime-slider"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="baseSpdSlider" className="font-semibold text-[#d4d8e0]">
              Base PWM
            </label>
            <span className="font-mono text-[#f4f6f8] tabular-nums">{speed}</span>
          </div>
          <input
            id="baseSpdSlider"
            type="range"
            min={50}
            max={230}
            step={5}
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
