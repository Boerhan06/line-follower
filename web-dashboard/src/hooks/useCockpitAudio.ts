"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Bouncy Bikini Bottom island ukulele/steel-drum progression (C -> G7 -> C -> F)
const CHORDS: number[][] = [
  [261.63, 329.63, 392.0, 523.25], // C
  [196.0, 246.94, 293.66, 349.23], // G7
  [261.63, 329.63, 392.0, 523.25], // C
  [174.61, 220.0, 261.63, 349.23], // F
];

const BASS_NOTES = [130.81, 98.0, 130.81, 87.31];

// Cheerful SpongeBob-style tropical ukulele/marimba melody per bar (8 eighth-notes)
const MELODY_BARS: number[][] = [
  [523.25, 659.25, 783.99, 659.25, 587.33, 659.25, 523.25, 392.0],
  [587.33, 698.46, 783.99, 587.33, 493.88, 587.33, 392.0, 493.88],
  [523.25, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33, 523.25],
  [698.46, 880.0, 783.99, 698.46, 659.25, 587.33, 523.25, 392.0],
];

export function useCockpitAudio() {
  const [playing, setPlaying] = useState(false);
  const [bgmVolume, setBgmVolumeState] = useState(0.75);
  const bgmVolumeRef = useRef(0.75);
  const bgmCtxRef = useRef<AudioContext | null>(null);
  const bgmMasterRef = useRef<GainNode | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stepRef = useRef(0);

  const bgmAudioRef = useRef<HTMLAudioElement | null>(null);

  const setBgmVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    bgmVolumeRef.current = clamped;
    setBgmVolumeState(clamped);
    if (bgmAudioRef.current) {
      bgmAudioRef.current.volume = clamped;
    }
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

  // --- Background Music (SpongeBob Closing Theme Audio) ---
  const stopAudio = useCallback(() => {
    if (bgmAudioRef.current) {
      bgmAudioRef.current.pause();
      bgmAudioRef.current.currentTime = 0;
    }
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
    const melody = MELODY_BARS[barIdx % MELODY_BARS.length];
    const barDur = 2.0; // Upbeat 120 BPM island tempo

    // Ukulele off-beat strums (beats 1, 2, 3, 4 with pluck envelope)
    for (let beat = 0; beat < 4; beat++) {
      const t = now + beat * (barDur / 4);
      chord.forEach((freq, sIdx) => {
        const strumT = t + sIdx * 0.012;
        const uOsc = ctx.createOscillator();
        const uGain = ctx.createGain();
        uOsc.type = "triangle";
        uOsc.frequency.setValueAtTime(freq, strumT);

        uGain.gain.setValueAtTime(0.0001, strumT);
        uGain.gain.linearRampToValueAtTime(beat % 2 === 1 ? 0.14 : 0.09, strumT + 0.012);
        uGain.gain.exponentialRampToValueAtTime(0.0001, strumT + 0.24);

        uOsc.connect(uGain);
        uGain.connect(master);
        uOsc.start(strumT);
        uOsc.stop(strumT + 0.26);
      });
    }

    // Bouncy tuba/bassline on root & fifth
    for (let beat = 0; beat < 4; beat++) {
      const t = now + beat * (barDur / 4);
      const bOsc = ctx.createOscillator();
      const bGain = ctx.createGain();
      bOsc.type = "sine";
      bOsc.frequency.setValueAtTime(beat % 2 === 0 ? bassFreq : bassFreq * 1.5, t);

      bGain.gain.setValueAtTime(0.0001, t);
      bGain.gain.linearRampToValueAtTime(0.32, t + 0.02);
      bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

      bOsc.connect(bGain);
      bGain.connect(master);
      bOsc.start(t);
      bOsc.stop(t + 0.3);
    }

    // Steel-drum / marimba SpongeBob-style tropical lead
    melody.forEach((noteFreq, i) => {
      const t = now + i * (barDur / 8);
      const mOsc = ctx.createOscillator();
      const mGain = ctx.createGain();
      mOsc.type = "sine";
      mOsc.frequency.setValueAtTime(noteFreq, t);

      mGain.gain.setValueAtTime(0.0001, t);
      mGain.gain.linearRampToValueAtTime(0.18, t + 0.01);
      mGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);

      mOsc.connect(mGain);
      mGain.connect(master);
      mOsc.start(t);
      mOsc.stop(t + 0.22);
    });
  }, []);

  const startAudio = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (!bgmAudioRef.current) {
      const audio = new Audio("/audio/spongebob-bgm.mp4");
      audio.loop = true;
      bgmAudioRef.current = audio;
    }
    bgmAudioRef.current.volume = bgmVolumeRef.current;
    try {
      await bgmAudioRef.current.play();
      setPlaying(true);
    } catch (_) {
      setPlaying(false);
    }
  }, []);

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
