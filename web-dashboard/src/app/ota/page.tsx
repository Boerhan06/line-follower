"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";

type UploadState = "idle" | "uploading" | "success" | "error";

export default function OtaUploadPage() {
  const [espIp, setEspIp] = useState("192.168.4.1");
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [status, setStatus] = useState<UploadState>("idle");
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  function pickFile(f: File | null) {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".bin")) {
      setStatus("error");
      setMessage("Format file harus .bin (hasil dari perintah npm run build:bin).");
      return;
    }
    setFile(f);
    setStatus("idle");
    setProgress(0);
    setMessage("");
  }

  function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;

    const cleanIp = espIp.trim().replace(/^https?:\/\//, "").replace(/\/$/, "") || "192.168.4.1";
    const url = `http://${cleanIp}/api/ota`;

    const formData = new FormData();
    formData.append("firmware", file, file.name);

    const xhr = new XMLHttpRequest();
    setStatus("uploading");
    setProgress(0);
    setMessage(`Mengirim ${file.name} ke ${cleanIp}...`);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        setProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        setProgress(100);
        setStatus("success");
        setMessage("Firmware berhasil di-upload! ESP32-S3 sedang restart (tunggu ~5 detik).");
      } else {
        setStatus("error");
        setMessage(`Upload ditolak (HTTP ${xhr.status}). Pastikan file .bin valid untuk ESP32-S3.`);
      }
    };

    xhr.onerror = () => {
      setStatus("error");
      setMessage(
        `Gagal menghubungi ${cleanIp}. Pastikan Wi-Fi terhubung ke LineFollower-S3 dan firmware OTA sudah terpasang.`
      );
    };

    xhr.open("POST", url, true);
    xhr.send(formData);
  }

  return (
    <div className="min-h-screen bg-[#0b0c0e] text-[#f4f6f8]">
      <header className="sticky top-0 z-40 border-b border-[#1e2127] bg-[#101216]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[920px] items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#f4f6f8]">
              <svg width="32" height="32" viewBox="0 0 64 64" fill="none" aria-hidden="true">
                <path
                  d="M10 47L25 17H54L39 47H10Z"
                  fill="#0b0c0e"
                  stroke="#c8f135"
                  strokeWidth="5"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">Update OTA</h1>
              <p className="text-xs text-[#8b929e]">Mobil Elmo · ESP32-S3 SuperMini</p>
            </div>
          </div>

          <Link
            href="/"
            className="inline-flex min-h-[38px] items-center rounded-full border border-[#262a31] bg-[#16181c] px-4 text-xs font-semibold text-[#d4d8e0] transition hover:border-[#c8f135] hover:text-white"
          >
            Kembali
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-[680px] px-4 py-8 sm:px-6">
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24 }}
          className="rounded-[22px] border border-[#262a31] bg-[#16181c] p-6"
          aria-labelledby="otaCardHeading"
        >
          <div className="mb-5 flex items-center justify-between gap-2">
            <h2 id="otaCardHeading" className="text-base font-bold text-white">
              Upload Firmware Wi-Fi
            </h2>
            <span className="rounded-lg bg-[#1e2127] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#c8f135]">
              .bin
            </span>
          </div>

          <form onSubmit={handleUpload} className="space-y-5">
            {/* Target IP */}
            <div className="space-y-1.5">
              <label htmlFor="otaIp" className="block text-xs font-semibold text-[#d4d8e0]">
                IP ESP32-S3
              </label>
              <input
                id="otaIp"
                type="text"
                value={espIp}
                onChange={(e) => setEspIp(e.target.value)}
                placeholder="192.168.4.1"
                disabled={status === "uploading"}
                className="min-h-[42px] w-full rounded-xl border border-[#2c313a] bg-[#0b0c0e] px-3.5 font-mono text-sm text-white outline-none focus:border-[#c8f135]"
              />
            </div>

            {/* File Dropzone */}
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".bin"
                className="hidden"
                onChange={(e) => pickFile(e.target.files?.[0] || null)}
              />
              <button
                type="button"
                disabled={status === "uploading"}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  pickFile(e.dataTransfer.files?.[0] || null);
                }}
                className={`flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition ${
                  dragOver
                    ? "border-[#c8f135] bg-[#c8f135]/10"
                    : "border-[#2e333d] bg-[#111317] hover:border-[#c8f135]/70"
                }`}
              >
                <span className="text-sm font-bold text-white">
                  {file ? file.name : "Pilih atau seret file .bin ke sini"}
                </span>
                <span className="font-mono text-xs text-[#8b929e]">
                  {file
                    ? `${(file.size / 1024).toFixed(1)} KB`
                    : "Buat file .bin lewat terminal: npm run build:bin"}
                </span>
              </button>
            </div>

            {/* Progress Bar */}
            {(status === "uploading" || status === "success") && (
              <div className="space-y-1.5">
                <div className="flex justify-between font-mono text-xs">
                  <span className="text-[#8b929e]">Progres</span>
                  <span className="text-[#c8f135] tabular-nums">{progress}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#23272e]">
                  <div
                    className="h-full rounded-full bg-[#c8f135] transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Status Feedback */}
            {message && (
              <div
                role="status"
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                  status === "success"
                    ? "border-[#c8f135]/50 bg-[#c8f135]/10 text-[#d9f99d]"
                    : status === "error"
                      ? "border-[#ef4444]/60 bg-[#ef4444]/10 text-[#fecaca]"
                      : "border-[#2c313a] bg-[#1e2127] text-[#d4d8e0]"
                }`}
              >
                {message}
              </div>
            )}

            <motion.button
              whileTap={{ scale: 0.98 }}
              type="submit"
              disabled={!file || status === "uploading"}
              className="min-h-[44px] w-full rounded-xl bg-[#c8f135] px-4 text-sm font-bold text-[#0b0c0e] transition hover:bg-[#d8fa5c] disabled:opacity-50"
            >
              {status === "uploading" ? "Meng-upload..." : "Upload Firmware"}
            </motion.button>
          </form>

          {/* Compact CLI hint */}
          <div className="mt-6 border-t border-[#23272e] pt-4 text-xs text-[#8b929e]">
            <p className="mb-1.5 font-semibold text-[#d4d8e0]">Atau via Terminal:</p>
            <div className="grid gap-1 font-mono text-[11px]">
              <span>npm run upload        (USB)</span>
              <span>npm run upload:wifi   (Wi-Fi OTA)</span>
              <span>npm run build:bin     (Export .bin)</span>
            </div>
          </div>
        </motion.section>
      </main>
    </div>
  );
}
