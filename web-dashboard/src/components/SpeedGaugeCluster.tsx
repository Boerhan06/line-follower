"use client";

interface SpeedGaugeClusterProps {
  leftPwm: number;
  rightPwm: number;
}

function MiniArcGauge({
  label,
  value,
  max = 255,
}: {
  label: string;
  value: number;
  max?: number;
}) {
  const ratio = Math.min(1, Math.abs(value) / max);
  const r = 34;
  const circ = Math.PI * r; // semi-circle
  const dashOffset = circ * (1 - ratio);
  const isReverse = value < 0;

  return (
    <div className="flex flex-col items-center">
      <svg
        width="88"
        height="56"
        viewBox="0 0 88 56"
        className="h-auto w-[70px] md:w-[88px]"
        aria-hidden="true"
      >
        <path
          d="M 10 46 A 34 34 0 0 1 78 46"
          fill="none"
          stroke="#262a31"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M 10 46 A 34 34 0 0 1 78 46"
          fill="none"
          stroke={isReverse ? "#22d3ee" : "#c8f135"}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
          style={{ transition: "stroke-dashoffset 140ms linear" }}
        />
      </svg>
      <span className="-mt-2 font-mono text-xs font-bold text-[#f4f6f8] tabular-nums">
        {value}
      </span>
      <span className="text-[11px] text-[#8b929e]">{label}</span>
    </div>
  );
}

export function SpeedGaugeCluster({ leftPwm, rightPwm }: SpeedGaugeClusterProps) {
  const avgPwm = Math.round((Math.abs(leftPwm) + Math.abs(rightPwm)) / 2);
  const estCmPerSec = Math.round((avgPwm / 255) * 65);
  const ratio = Math.min(1, avgPwm / 255);

  const tickCount = 25;
  const activeTicks = Math.round(ratio * tickCount);

  return (
    <section
      className="flex items-center justify-between gap-1 rounded-xl border border-[#262a31] bg-[#16181c] px-2.5 py-3 md:gap-2 md:rounded-[22px] md:px-4 md:py-4"
      aria-label="Kecepatan motor"
    >
      <MiniArcGauge label="Kiri" value={leftPwm} />

      {/* Center Radial Speedometer matching reference cockpit */}
      <div className="relative flex flex-col items-center justify-center">
        <svg
          width="168"
          height="132"
          viewBox="0 0 168 132"
          className="h-auto w-[136px] md:w-[168px]"
          aria-hidden="true"
        >
          {Array.from({ length: tickCount }).map((_, i) => {
            const angleDeg = -210 + (i / (tickCount - 1)) * 240;
            const rad = (angleDeg * Math.PI) / 180;
            const cx = 84;
            const cy = 84;
            const inner = i % 4 === 0 ? 54 : 60;
            const outer = 70;
            const x1 = cx + Math.cos(rad) * inner;
            const y1 = cy + Math.sin(rad) * inner;
            const x2 = cx + Math.cos(rad) * outer;
            const y2 = cy + Math.sin(rad) * outer;
            const isLit = i < activeTicks;
            return (
              <line
                key={i}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isLit ? "#c8f135" : "#2b303a"}
                strokeWidth={i % 4 === 0 ? 3 : 2}
                strokeLinecap="round"
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute top-[42px] flex flex-col items-center md:top-[54px]">
          <span className="font-mono text-2xl font-bold leading-none text-white tabular-nums md:text-3xl">
            {estCmPerSec}
          </span>
          <span className="mt-1 text-[11px] font-medium text-[#8b929e]">cm/s</span>
          <span className="mt-0.5 font-mono text-[10px] text-[#c8f135] tabular-nums">
            PWM {avgPwm}
          </span>
        </div>
      </div>

      <MiniArcGauge label="Kanan" value={rightPwm} />
    </section>
  );
}
