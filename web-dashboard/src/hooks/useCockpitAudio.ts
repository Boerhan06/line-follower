"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Chill night-drive chord progression (Am7 -> Fmaj7 -> Cmaj7 -> G6)
const CHORDS: number[][] = [
  [220.0, 261.63, 329.63, 392.0],
  [174.61, 220.0, 261.63, 329.63],
  [130.81, 196.0, 246.94, 329.63],
  [196.0, 246.94, 293.66, 329.63],
];

const BASS_NOTES = [110.0, 87.31, 65.41, 98.0];

export function useCockpitAudio() {
  const [playing, setPlaying] = useState(false);
  const bgmCtxRef = useRef<AudioContext | null>(null);
  const bgmMasterRef = useRef<GainNode | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stepRef = useRef(0);

  // Separate lightweight AudioContext for instant UI & Telemetry SFX
  const sfxCtxRef = useRef<AudioContext | null>(null);

  const getSfxCtx = useCallback((): AudioContext | null => {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sfxCtxRef.current || sfxCtxRef.current.state === "closed") {
      sfxCtxRef.current = new AudioCtx();
    }
    if (sfxCtxRef.current.state === "suspended") {
      sfxCtxRef.current.resume().catch(() => {});
    }
    return sfxCtxRef.current;
  }, []);

  // --- Sound Effects (SFX) ---
  const playClick = useCallback(() => {
    const ctx = getSfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }, [getSfxCtx]);

  const playDrive = useCallback(
    (isStop: boolean) => {
      const ctx = getSfxCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      if (isStop) {
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.09);
      } else {
        osc.frequency.setValueAtTime(260, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
      }
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    },
    [getSfxCtx]
  );

  const playFan = useCallback(
    (on: boolean) => {
      const ctx = getSfxCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(on ? 900 : 500, now);

      osc.frequency.setValueAtTime(on ? 180 : 480, now);
      osc.frequency.exponentialRampToValueAtTime(on ? 520 : 150, now + 0.22);

      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    },
    [getSfxCtx]
  );

  const playSave = useCallback(() => {
    const ctx = getSfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [587.33, 880.0]; // D5 -> A5 crisp confirmation chime
    notes.forEach((freq, i) => {
      const t = now + i * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }, [getSfxCtx]);

  const playEstop = useCallback(() => {
    const ctx = getSfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.14].forEach((offset) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(110, t + 0.11);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }, [getSfxCtx]);

  const playFlameAlert = useCallback(() => {
    const ctx = getSfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.15, 0.3].forEach((offset) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(980, t);
      osc.frequency.setValueAtTime(740, t + 0.06);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }, [getSfxCtx]);

  // --- Background Music (Ambient Night-Drive Synth) ---
  const stopAudio = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (bgmMasterRef.current && bgmCtxRef.current) {
      const now = bgmCtxRef.current.currentTime;
      bgmMasterRef.current.gain.cancelScheduledValues(now);
      bgmMasterRef.current.gain.setTargetAtTime(0.0001, now, 0.08);
    }
    setTimeout(() => {
      if (bgmCtxRef.current) {
        bgmCtxRef.current.close().catch(() => {});
        bgmCtxRef.current = null;
        bgmMasterRef.current = null;
      }
    }, 220);
    setPlaying(false);
  }, []);

  const scheduleBar = useCallback((ctx: AudioContext, master: GainNode, barIdx: number) => {
    const now = ctx.currentTime;
    const chord = CHORDS[barIdx % CHORDS.length];
    const bassFreq = BASS_NOTES[barIdx % BASS_NOTES.length];
    const barDur = 2.4;

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = "lowpass";
    padFilter.frequency.setValueAtTime(620, now);
    padFilter.frequency.exponentialRampToValueAtTime(980, now + barDur * 0.5);
    padFilter.frequency.exponentialRampToValueAtTime(520, now + barDur);
    padFilter.connect(master);

    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.0001, now);
    padGain.gain.linearRampToValueAtTime(0.11, now + 0.35);
    padGain.gain.setValueAtTime(0.1, now + barDur - 0.4);
    padGain.gain.exponentialRampToValueAtTime(0.0001, now + barDur);
    padGain.connect(padFilter);

    chord.forEach((freq) => {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      osc.connect(padGain);
      osc.start(now);
      osc.stop(now + barDur + 0.05);
    });

    for (let beat = 0; beat < 4; beat++) {
      const t = now + beat * (barDur / 4);
      const bOsc = ctx.createOscillator();
      const bGain = ctx.createGain();
      const bFilter = ctx.createBiquadFilter();

      bOsc.type = "sine";
      bOsc.frequency.setValueAtTime(bassFreq, t);

      bFilter.type = "lowpass";
      bFilter.frequency.setValueAtTime(240, t);

      bGain.gain.setValueAtTime(0.0001, t);
      bGain.gain.linearRampToValueAtTime(beat === 0 ? 0.22 : 0.14, t + 0.03);
      bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);

      bOsc.connect(bFilter);
      bFilter.connect(bGain);
      bGain.connect(master);

      bOsc.start(t);
      bOsc.stop(t + 0.45);
    }

    const arpPattern = [0, 2, 1, 3, 2, 1, 3, 2];
    arpPattern.forEach((noteIdx, i) => {
      const t = now + i * (barDur / 8);
      const aOsc = ctx.createOscillator();
      const aGain = ctx.createGain();
      aOsc.type = "sine";
      aOsc.frequency.setValueAtTime(chord[noteIdx] * 2, t);

      aGain.gain.setValueAtTime(0.0001, t);
      aGain.gain.linearRampToValueAtTime(0.045, t + 0.015);
      aGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      aOsc.connect(aGain);
      aGain.connect(master);
      aOsc.start(t);
      aOsc.stop(t + 0.26);
    });
  }, []);

  const startAudio = useCallback(async () => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.32, ctx.currentTime);
    master.connect(ctx.destination);

    bgmCtxRef.current = ctx;
    bgmMasterRef.current = master;
    stepRef.current = 0;

    scheduleBar(ctx, master, 0);
    timerRef.current = setInterval(() => {
      stepRef.current += 1;
      if (bgmCtxRef.current && bgmMasterRef.current) {
        scheduleBar(bgmCtxRef.current, bgmMasterRef.current, stepRef.current);
      }
    }, 2400);

    setPlaying(true);
  }, [scheduleBar]);

  const toggleAudio = useCallback(() => {
    playClick();
    if (playing) {
      stopAudio();
    } else {
      startAudio();
    }
  }, [playing, startAudio, stopAudio, playClick]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (bgmCtxRef.current) bgmCtxRef.current.close().catch(() => {});
      if (sfxCtxRef.current) sfxCtxRef.current.close().catch(() => {});
    };
  }, []);

  return {
    playing,
    toggleAudio,
    playClick,
    playDrive,
    playFan,
    playSave,
    playEstop,
    playFlameAlert,
  };
}
