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
  const [bgmVolume, setBgmVolumeState] = useState(0.75);
  const bgmVolumeRef = useRef(0.75);
  const bgmCtxRef = useRef<AudioContext | null>(null);
  const bgmMasterRef = useRef<GainNode | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stepRef = useRef(0);

  const setBgmVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    bgmVolumeRef.current = clamped;
    setBgmVolumeState(clamped);
    if (bgmMasterRef.current && bgmCtxRef.current) {
      bgmMasterRef.current.gain.setTargetAtTime(
        Math.max(0.0001, clamped),
        bgmCtxRef.current.currentTime,
        0.04
      );
    }
  }, []);

  // Shared AudioContext for SFX & live engine throttle
  const sfxCtxRef = useRef<AudioContext | null>(null);
  const engineRef = useRef<{
    oscMain: OscillatorNode;
    oscWhine: OscillatorNode;
    filter: BiquadFilterNode;
    gain: GainNode;
  } | null>(null);
  const fanRef = useRef<{
    noise: AudioBufferSourceNode;
    hum: OscillatorNode;
    bandpass: BiquadFilterNode;
    gain: GainNode;
  } | null>(null);

  const getSfxCtx = useCallback((createIfMissing = true): AudioContext | null => {
    if (typeof window === "undefined") return null;
    if (!sfxCtxRef.current || sfxCtxRef.current.state === "closed") {
      if (!createIfMissing) return null;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      sfxCtxRef.current = new AudioCtx();
    }
    if (sfxCtxRef.current.state === "suspended" && createIfMissing) {
      sfxCtxRef.current.resume().catch(() => {});
    }
    return sfxCtxRef.current;
  }, []);

  const ensureEngineNodes = useCallback((ctx: AudioContext) => {
    if (engineRef.current) return engineRef.current;

    const oscMain = ctx.createOscillator();
    const oscWhine = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    // Low engine purr + futuristic EV motorsport whine
    oscMain.type = "sawtooth";
    oscMain.frequency.setValueAtTime(65, ctx.currentTime);

    oscWhine.type = "triangle";
    oscWhine.frequency.setValueAtTime(195, ctx.currentTime);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(260, ctx.currentTime);
    filter.Q.setValueAtTime(3.2, ctx.currentTime);

    gain.gain.setValueAtTime(0.0001, ctx.currentTime);

    oscMain.connect(filter);
    oscWhine.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    oscMain.start();
    oscWhine.start();

    engineRef.current = { oscMain, oscWhine, filter, gain };
    return engineRef.current;
  }, []);

  // Live throttle / gas sound reacting smoothly to PWM speed (Auto & Manual)
  const updateEngine = useCallback(
    (leftPwm: number, rightPwm: number) => {
      const ctx = getSfxCtx(false);
      if (!ctx || ctx.state !== "running") return;

      const avg = (Math.abs(leftPwm) + Math.abs(rightPwm)) / 2;
      const ratio = Math.min(1, avg / 255);
      const now = ctx.currentTime;

      if (ratio < 0.03) {
        if (engineRef.current) {
          engineRef.current.gain.gain.setTargetAtTime(0.0001, now, 0.08);
        }
        return;
      }

      const eng = ensureEngineNodes(ctx);
      // Pitch rises smoothly as the car accelerates ("ngegas")
      const baseFreq = 62 + ratio * 155; // 62 Hz idle -> 217 Hz full gas
      const whineFreq = 190 + ratio * 520; // subtle EV turbine whine
      const cutoff = 280 + ratio * 1150;
      const targetVol = 0.06 + ratio * 0.16;

      eng.oscMain.frequency.setTargetAtTime(baseFreq, now, 0.06);
      eng.oscWhine.frequency.setTargetAtTime(whineFreq, now, 0.06);
      eng.filter.frequency.setTargetAtTime(cutoff, now, 0.07);
      eng.gain.gain.setTargetAtTime(targetVol, now, 0.06);
    },
    [getSfxCtx, ensureEngineNodes]
  );

  const ensureFanNodes = useCallback((ctx: AudioContext) => {
    if (fanRef.current) return fanRef.current;

    // 2-second seamless white noise buffer for realistic fan airflow whoosh
    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = "bandpass";
    bandpass.frequency.setValueAtTime(900, ctx.currentTime);
    bandpass.Q.setValueAtTime(1.1, ctx.currentTime);

    const hum = ctx.createOscillator();
    hum.type = "triangle";
    hum.frequency.setValueAtTime(220, ctx.currentTime);

    const humGain = ctx.createGain();
    humGain.gain.setValueAtTime(0.14, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);

    noise.connect(bandpass);
    bandpass.connect(gain);
    hum.connect(humGain);
    humGain.connect(gain);
    gain.connect(ctx.destination);

    noise.start();
    hum.start();

    fanRef.current = { noise, hum, bandpass, gain };
    return fanRef.current;
  }, []);

  // Live continuous cooling fan airflow sound reacting to fanOn & fanPwm (0..100%)
  const updateFanSound = useCallback(
    (fanOn: boolean, fanPwm: number) => {
      const ctx = getSfxCtx(false);
      if (!ctx || ctx.state !== "running") return;

      const now = ctx.currentTime;
      if (!fanOn || fanPwm <= 0) {
        if (fanRef.current) {
          fanRef.current.gain.gain.setTargetAtTime(0.0001, now, 0.14);
        }
        return;
      }

      const ratio = Math.min(1, Math.max(0.2, fanPwm / 100));
      const f = ensureFanNodes(ctx);
      f.bandpass.frequency.setTargetAtTime(620 + ratio * 1050, now, 0.12);
      f.hum.frequency.setTargetAtTime(150 + ratio * 210, now, 0.12);
      f.gain.gain.setTargetAtTime(0.07 + ratio * 0.14, now, 0.12);
    },
    [getSfxCtx, ensureFanNodes]
  );

  // --- Sound Effects (SFX) ---
  const playClick = useCallback(() => {
    const ctx = getSfxCtx(true);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }, [getSfxCtx]);

  // Throttle punch / brake whoosh when pressing drive buttons
  const playDrive = useCallback(
    (isStop: boolean) => {
      const ctx = getSfxCtx(true);
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = isStop ? "triangle" : "sawtooth";
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(isStop ? 420 : 950, now);

      if (isStop) {
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(75, now + 0.16);
      } else {
        // Initial gas rev punch ("ngeng!")
        osc.frequency.setValueAtTime(85, now);
        osc.frequency.exponentialRampToValueAtTime(220, now + 0.16);
      }

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    },
    [getSfxCtx]
  );

  const playFan = useCallback(
    (on: boolean) => {
      const ctx = getSfxCtx(true);
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(on ? 1050 : 550, now);

      osc.frequency.setValueAtTime(on ? 180 : 480, now);
      osc.frequency.exponentialRampToValueAtTime(on ? 540 : 150, now + 0.24);

      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.27);
    },
    [getSfxCtx]
  );

  const playSave = useCallback(() => {
    const ctx = getSfxCtx(true);
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [587.33, 880.0];
    notes.forEach((freq, i) => {
      const t = now + i * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }, [getSfxCtx]);

  const playEstop = useCallback(() => {
    const ctx = getSfxCtx(true);
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.14].forEach((offset) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(110, t + 0.11);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }, [getSfxCtx]);

  const playFlameAlert = useCallback(() => {
    const ctx = getSfxCtx(true);
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.15, 0.3].forEach((offset) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(980, t);
      osc.frequency.setValueAtTime(740, t + 0.06);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }, [getSfxCtx]);

  // --- Background Music (Boosted Night-Drive Synth) ---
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
    padFilter.frequency.setValueAtTime(820, now);
    padFilter.frequency.exponentialRampToValueAtTime(1250, now + barDur * 0.5);
    padFilter.frequency.exponentialRampToValueAtTime(700, now + barDur);
    padFilter.connect(master);

    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.0001, now);
    padGain.gain.linearRampToValueAtTime(0.22, now + 0.3);
    padGain.gain.setValueAtTime(0.2, now + barDur - 0.35);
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
      bFilter.frequency.setValueAtTime(300, t);

      bGain.gain.setValueAtTime(0.0001, t);
      bGain.gain.linearRampToValueAtTime(beat === 0 ? 0.42 : 0.28, t + 0.03);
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
      aGain.gain.linearRampToValueAtTime(0.11, t + 0.015);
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
    master.gain.setValueAtTime(Math.max(0.0001, bgmVolumeRef.current), ctx.currentTime);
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
    bgmVolume,
    setBgmVolume,
    toggleAudio,
    updateEngine,
    updateFanSound,
    playClick,
    playDrive,
    playFan,
    playSave,
    playEstop,
    playFlameAlert,
  };
}
