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
  const [filter, setFilter] = useState<"ALL" | "ERROR" | "CMD">("ALL");
  const [copied, setCopied] = useState(false);

  const visibleLogs =
    filter === "ERROR"
      ? logs.filter((l) => l.level === "ERROR" || l.level === "WARN")
      : filter === "CMD"
        ? logs.filter((l) => ["CMD", "DRIVE", "MODE", "FAN", "PID", "ESTOP"].includes(l.source))
        : logs;

  const errorCount = logs.filter((l) => l.level === "ERROR").length;
  const warnCount = logs.filter((l) => l.level === "WARN").length;

  async function handleCopy() {
    if (visibleLogs.length === 0) return;
    const text = visibleLogs
      .map((l) => `[${l.time}] [${l.level}] [${l.source}] ${l.message}${l.detail ? `\n    -> ${l.detail}` : ""}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (_) {}
  }

  return (
    <section
      className="mt-3 rounded-xl border border-[#262a31] bg-[#16181c] p-3.5 md:mt-5 md:rounded-[22px] md:p-5"
      aria-labelledby="logCardHeading"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 md:mb-3.5 md:gap-3">
        <div className="flex flex-wrap items-center gap-2 md:gap-2.5">
          <h2 id="logCardHeading" className="text-sm font-semibold text-[#f4f6f8] md:text-base md:font-bold">
            Log Sistem
          </h2>
          <span className="rounded-lg bg-[#1e2127] px-2 py-0.5 font-mono text-[11px] text-[#8b929e] tabular-nums">
            {logs.length} baris
          </span>
          {errorCount > 0 && (
            <span className="rounded-lg border border-[#ef4444]/50 bg-[#ef4444]/15 px-2 py-0.5 font-mono text-[11px] font-bold text-[#fecaca] tabular-nums">
              {errorCount} Error
            </span>
          )}
          {warnCount > 0 && (
            <span className="rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/15 px-2 py-0.5 font-mono text-[11px] font-bold text-[#fcd34d] tabular-nums">
              {warnCount} Warn
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-[#2c313a] bg-[#111317] p-0.5 text-[11px] font-semibold">
            {(
              [
                { id: "ALL", label: "Semua" },
                { id: "CMD", label: "Perintah" },
                { id: "ERROR", label: "Error" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                aria-pressed={filter === tab.id}
                className={`min-h-[28px] rounded-md px-2.5 transition ${
                  filter === tab.id
                    ? tab.id === "ERROR"
                      ? "bg-[#ef4444] text-white"
                      : "bg-[#c8f135] text-[#0b0c0e]"
                    : "text-[#8b929e] hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            disabled={visibleLogs.length === 0}
            className="min-h-[32px] rounded-lg border border-[#2c313a] bg-[#1e2127] px-3 text-xs font-semibold text-[#d4d8e0] transition hover:border-[#c8f135] hover:text-white disabled:opacity-45"
          >
            {copied ? "Tersalin" : "Salin"}
          </button>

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

      <div className="max-h-[240px] overflow-y-auto rounded-xl border border-[#23272e] bg-[#111317] p-2.5 md:max-h-[340px] md:p-3">
        {visibleLogs.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#8b929e] md:py-8">
            {filter === "ERROR"
              ? "Belum ada error atau peringatan tercatat."
              : "Belum ada aktivitas tercatat."}
          </p>
        ) : (
          <ul className="space-y-1.5 font-mono text-[11px] md:space-y-2 md:text-xs">
            {visibleLogs.map((entry) => (
              <li
                key={entry.id}
                className="rounded-lg border border-[#1d2128] bg-[#16181c]/80 px-2.5 py-2 md:px-3"
              >
                <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
                  <span className="shrink-0 text-[#6b7280] tabular-nums">{entry.time}</span>
                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.2 text-[10px] font-bold ${LEVEL_BADGE[entry.level]}`}
                  >
                    {entry.level}
                  </span>
                  <span className="shrink-0 rounded bg-[#23272e] px-1.5 py-0.2 text-[10px] font-semibold text-[#9ca3af]">
                    {entry.source}
                  </span>
                  <span className="line-clamp-2 break-words text-[#f4f6f8] md:line-clamp-none">
                    {entry.message}
                  </span>
                </div>
                {entry.detail && (
                  <p className="mt-1 line-clamp-2 pl-0.5 text-[10px] break-all text-[#8b929e] md:line-clamp-none md:pl-1 md:text-[11px]">
                    {entry.detail}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
