"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface AnalogStickProps {
  limitPct: number;
  disabled?: boolean;
  onMove: (x: number, y: number, limitPct: number) => void;
}

export function AnalogStick({ limitPct, disabled = false, onMove }: AnalogStickProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const coordsRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastSentAtRef = useRef(0);
  const keepaliveRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [knobPx, setKnobPx] = useState<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const [norm, setNorm] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const stopStick = useCallback(() => {
    draggingRef.current = false;
    setActive(false);
    setKnobPx({ dx: 0, dy: 0 });
    setNorm({ x: 0, y: 0 });
    coordsRef.current = { x: 0, y: 0 };
    if (keepaliveRef.current) {
      clearInterval(keepaliveRef.current);
      keepaliveRef.current = null;
    }
    onMove(0, 0, limitPct);
  }, [limitPct, onMove]);

  const updateFromPointer = useCallback(
    (clientX: number, clientY: number, force = false) => {
      const el = padRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const maxRadius = Math.max(24, (rect.width - 56) / 2);
      let dx = clientX - rect.left - rect.width / 2;
      let dy = clientY - rect.top - rect.height / 2;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }

      let nx = Math.round((dx / maxRadius) * 100);
      let ny = Math.round((-dy / maxRadius) * 100);
      if (Math.abs(nx) < 8) nx = 0;
      if (Math.abs(ny) < 8) ny = 0;

      setKnobPx({ dx, dy });
      setNorm({ x: nx, y: ny });
      coordsRef.current = { x: nx, y: ny };

      const now = Date.now();
      if (force || now - lastSentAtRef.current >= 90) {
        lastSentAtRef.current = now;
        onMove(nx, ny, limitPct);
      }
    },
    [limitPct, onMove]
  );

  useEffect(() => {
    return () => {
      if (keepaliveRef.current) clearInterval(keepaliveRef.current);
    };
  }, []);

  const directionLabel =
    norm.y > 12
      ? norm.x > 18
        ? "MAJU KANAN"
        : norm.x < -18
          ? "MAJU KIRI"
          : "MAJU"
      : norm.y < -12
        ? "MUNDUR"
        : norm.x > 12
          ? "PUTAR KANAN"
          : norm.x < -12
            ? "PUTAR KIRI"
            : "SIAGA";

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        ref={padRef}
        role="application"
        aria-label="Joystick analog manual"
        onPointerDown={(e) => {
          if (disabled) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          draggingRef.current = true;
          setActive(true);
          updateFromPointer(e.clientX, e.clientY, true);
          if (keepaliveRef.current) clearInterval(keepaliveRef.current);
          keepaliveRef.current = setInterval(() => {
            if (draggingRef.current) {
              const c = coordsRef.current;
              onMove(c.x, c.y, limitPct);
            }
          }, 150);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current || disabled) return;
          updateFromPointer(e.clientX, e.clientY, false);
        }}
        onPointerUp={() => draggingRef.current && stopStick()}
        onPointerCancel={() => draggingRef.current && stopStick()}
        className={`relative h-36 w-36 touch-none select-none rounded-full border-2 transition md:h-40 md:w-40 ${
          disabled
            ? "cursor-not-allowed border-[#262a31] bg-[#111317] opacity-40"
            : active
              ? "cursor-grabbing border-[#c8f135] bg-[radial-gradient(circle,#22291c,#14171c_70%,#0d0f12)]"
              : "cursor-grab border-[#2e3440] bg-[radial-gradient(circle,#1c2026,#13161b_70%,#0d0f12)]"
        }`}
      >
        <span className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 text-[9px] font-bold text-[#6c7380]">
          MAJU
        </span>
        <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 text-[9px] font-bold text-[#6c7380]">
          MUNDUR
        </span>
        <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-[9px] font-bold text-[#6c7380]">
          KIRI
        </span>
        <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[9px] font-bold text-[#6c7380]">
          KANAN
        </span>

        <div className="pointer-events-none absolute top-1/2 right-3 left-3 h-px bg-[#2a2f38]/80" />
        <div className="pointer-events-none absolute top-3 bottom-3 left-1/2 w-px bg-[#2a2f38]/80" />

        <div
          style={{
            transform: `translate(-50%, -50%) translate(${knobPx.dx}px, ${knobPx.dy}px)`,
          }}
          className={`pointer-events-none absolute top-1/2 left-1/2 h-14 w-14 rounded-full border-2 transition-colors ${
            active
              ? "border-[#e9ff99] bg-[#c8f135] shadow-[0_0_20px_rgba(200,241,53,0.45)]"
              : "border-[#9fc423] bg-[#c8f135]/90"
          }`}
        />
      </div>

      <div className="flex items-center gap-2 text-[11px]">
        <span className="rounded-md bg-[#1e2127] px-2 py-0.5 font-bold text-[#c8f135]">
          {directionLabel}
        </span>
        <span className="font-mono text-[#8b929e] tabular-nums">
          X:{norm.x} Y:{norm.y}
        </span>
      </div>
    </div>
  );
}
