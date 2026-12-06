import type { TrackPreset } from "@/types/robot";

export interface TrackPoint {
  x: number;
  y: number;
}

const SAMPLES = 160;

export function getTrackPoints(preset: TrackPreset): TrackPoint[] {
  if (preset === "NONE") return [];
  const pts: TrackPoint[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const a = (i / SAMPLES) * Math.PI * 2;
    if (preset === "OVAL") {
      pts.push({
        x: Math.cos(a) * 1.45,
        y: Math.sin(a) * 0.9 - 0.9,
      });
    } else {
      // Angka 8 (Lemniscate / Lissajous figure-8)
      pts.push({
        x: Math.sin(a) * 1.45,
        y: Math.sin(a * 2) * 0.72 - 0.5,
      });
    }
  }
  return pts;
}

// Titik awal & arah hadap robot tepat di atas lintasan
export function getTrackStartPose(preset: TrackPreset): { x: number; y: number; heading: number } {
  const pts = getTrackPoints(preset);
  if (pts.length < 2) {
    return { x: 0, y: 0, heading: -Math.PI / 2 };
  }
  const p0 = pts[0];
  const p1 = pts[1];
  return {
    x: p0.x,
    y: p0.y,
    heading: Math.atan2(p1.y - p0.y, p1.x - p0.x),
  };
}

// Jarak terdekat (meter) dari posisi sensor (sx, sy) ke garis lintasan
export function distanceToTrack(sx: number, sy: number, pts: TrackPoint[]): number {
  let minSq = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const dx = sx - pts[i].x;
    const dy = sy - pts[i].y;
    const dSq = dx * dx + dy * dy;
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}
