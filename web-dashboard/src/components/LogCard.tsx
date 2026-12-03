"use client";

import { useState } from "react";
import type { LogEntry, LogLevel } from "@/types/robot";

interface LogCardProps {
  logs: LogEntry[];
  onClear: () => void;
}

const LEVEL_BADGE: Record<LogLevel, string> = {
  OK: "bg-[#c8f135]/15 text-[#c8f135] border-[#c8f135]/35",
  INFO: "bg-[#22d3ee]/15 text-[#22d3ee] border-[#22d3ee]/35",
  WARN: "bg-[#f59e0b]/15 text-[#fcd34d] border-[#f59e0b]/40",
  ERROR: "bg-[#ef4444]/15 text-[#fecaca] border-[#ef4444]/50",
};

export function LogCard({ logs, onClear }: LogCardProps) {
  const [onlyErrors, setOnlyErrors] = useState(false);

  const visibleLogs = onlyErrors
    ? logs.filter((l) => l.level === "ERROR" || l.level === "WARN")
    : logs;

  const errorCount = logs.filter((l) => l.level === "ERROR").length;

  return (
    <section
      className="mt-5 rounded-[22px] border border-[#262a31] bg-[#16181c] p-5"
      aria-labelledby="logCardHeading"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 id="logCardHeading" className="text-base font-bold text-[#f4f6f8]">
            Log Sistem
          </h2>
          {errorCount > 0 && (
            <span className="rounded-lg border border-[#ef4444]/50 bg-[#ef4444]/15 px-2 py-0.5 font-mono text-[11px] font-bold text-[#fecaca] tabular-nums">
              {errorCount} Error
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-[#2c313a] bg-[#111317] p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setOnlyErrors(false)}
              aria-pressed={!onlyErrors}
              className={`min-h-[28px] rounded-md px-2.5 transition ${
                !onlyErrors ? "bg-[#c8f135] text-[#0b0c0e]" : "text-[#8b929e] hover:text-white"
              }`}
            >
              Semua
            </button>
            <button
              type="button"
              onClick={() => setOnlyErrors(true)}
              aria-pressed={onlyErrors}
              className={`min-h-[28px] rounded-md px-2.5 transition ${
                onlyErrors ? "bg-[#ef4444] text-white" : "text-[#8b929e] hover:text-white"
              }`}
            >
              Error
            </button>
          </div>

          <button
            type="button"
            onClick={onClear}
            disabled={logs.length === 0}
            className="min-h-[32px] rounded-lg border border-[#2c313a] bg-[#1e2127] px-3 text-xs font-semibold text-[#d4d8e0] transition hover:border-[#c8f135] hover:text-white disabled:opacity-45"
          >
            Bersihkan
          </button>
        </div>
      </div>

      <div className="max-h-[210px] overflow-y-auto rounded-xl border border-[#23272e] bg-[#111317] p-3">
        {visibleLogs.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#8b929e]">
            {onlyErrors
              ? "Belum ada error atau peringatan tercatat."
              : "Belum ada aktivitas tercatat. Aksi tombol, respon ESP32, dan error koneksi akan tampil di sini."}
          </p>
        ) : (
          <ul className="space-y-1.5 font-mono text-xs">
            {visibleLogs.map((entry) => (
              <li
                key={entry.id}
                className="flex items-start gap-2.5 rounded-lg border border-[#1d2128] bg-[#16181c]/70 px-2.5 py-1.5"
              >
                <span className="shrink-0 text-[#6b7280] tabular-nums">{entry.time}</span>
                <span
                  className={`shrink-0 rounded border px-1.5 py-0.2 text-[10px] font-bold ${LEVEL_BADGE[entry.level]}`}
                >
                  {entry.level}
                </span>
                <span className="break-words text-[#e5e7eb]">{entry.message}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
