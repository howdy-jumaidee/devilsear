import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { classifyMicError, type MicError } from "../components/mic-problem";
import {
  AudioEngine,
  autoCorrelate,
  bestChord,
  CLARITY_MIN,
  computeChroma,
  freqToNote,
} from "../lib/audio-engine";
import type { Mode } from "../lib/presets";

export type PitchStore = {
  get: () => number;
  subscribe: (fn: (pitch: number) => void) => () => void;
};

export function useListener(mode: Mode) {
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState<MicError | null>(null);
  const engineRef = useRef<AudioEngine | null>(null);
  const rafRef = useRef<number | null>(null);
  // Time-based silence tracking: everything the loop bails on after N seconds
  // uses wall-clock durations so 60Hz and 120Hz displays behave identically.
  const lastSignalAtRef = useRef<number>(0);

  const smoothedPitchRef = useRef<number>(-1);
  const listenersRef = useRef<Set<(pitch: number) => void>>(new Set());

  const emitPitch = useCallback((value: number) => {
    smoothedPitchRef.current = value;
    for (const fn of listenersRef.current) fn(value);
  }, []);

  const pitchStore = useMemo<PitchStore>(
    () => ({
      get: () => smoothedPitchRef.current,
      subscribe: (fn) => {
        listenersRef.current.add(fn);
        return () => {
          listenersRef.current.delete(fn);
        };
      },
    }),
    [],
  );

  // Note-mode: hold strongest recent note (time-based lock + vibrato tolerance).
  const holdRef = useRef<{ midi: number; freq: number; startTs: number }>({
    midi: -1,
    freq: -1,
    startTs: 0,
  });
  const [heldNote, setHeldNote] = useState<{ midi: number; freq: number } | null>(null);

  // Chord mode
  const chromaSmoothedRef = useRef<number[]>(new Array(12).fill(0));
  const [chord, setChord] = useState<{ label: string; confidence: number } | null>(null);

  // engineRef is claimed before the await: a second start returns at once, and
  // the unmount cleanup can stop a mic that is still opening (mic.cancelled).
  const start = useCallback(async () => {
    if (engineRef.current) return;
    setError(null);
    const engine = new AudioEngine();
    engineRef.current = engine;
    const mic = { cancelled: false, stop: engine.stop.bind(engine) };
    engine.stop = () => {
      mic.cancelled = true;
      mic.stop();
    };
    try {
      await engine.start();
    } catch (e: unknown) {
      mic.stop();
      if (engineRef.current === engine) engineRef.current = null;
      return setError(classifyMicError(e));
    }
    if (mic.cancelled || engineRef.current !== engine) return mic.stop();
    setRunning(true);
  }, []);

  const stop = useCallback(() => {
    engineRef.current?.stop();
    engineRef.current = null;
    setRunning(false);
    setPaused(false);
    lastSignalAtRef.current = 0;
    emitPitch(-1);
    holdRef.current = { midi: -1, freq: -1, startTs: 0 };
    setHeldNote(null);
    setChord(null);
    chromaSmoothedRef.current = new Array(12).fill(0);
  }, [emitPitch]);

  // Main animation loop (with idle auto-pause)
  useEffect(() => {
    if (!running) return;

    // Paused: run a light-touch RMS check a few times per second and resume
    // the full rAF loop as soon as sound crosses the gate again. The mic
    // stream stays live — this only cuts the per-frame detection work.
    if (paused) {
      const iv = setInterval(() => {
        const engine = engineRef.current;
        const buf = engine?.getTimeDomain();
        if (!buf) return;
        let rms = 0;
        for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
        rms = Math.sqrt(rms / buf.length);
        if (rms > 0.012) {
          // Reset transient state so resume doesn't glitch the needle.
          lastSignalAtRef.current = performance.now();
          smoothedPitchRef.current = -1;
          setPaused(false);
        }
      }, 250);
      return () => clearInterval(iv);
    }

    // Time thresholds (ms) — behavior at 60Hz matches the previous frame
    // counters; 120Hz displays now behave identically because we no longer
    // count frames.
    const IDLE_PAUSE_MS = 20_000;
    const NOTE_RELEASE_MS = 2_000;
    const CHORD_DECAY_MS = 130;
    const CHORD_CLEAR_MS = 1_500;
    const HOLD_LOCK_MS = 100;
    // Same-note tolerance for the held-note lock: ±0.6 semitones so light
    // vibrato / bends that cross a MIDI boundary don't reset the hold.
    const HOLD_TOLERANCE_SEMITONES = 0.6;

    lastSignalAtRef.current = performance.now();

    const loop = () => {
      const engine = engineRef.current;
      if (!engine) return;
      const now = performance.now();

      let sawSignal = false;

      if (mode === "tuner" || mode === "note") {
        const buf = engine.getTimeDomain();
        if (buf) {
          const { freq: f, clarity } = autoCorrelate(buf, engine.sampleRate);
          // Clarity gate: reject noise-flicker where NSDF has no clear peak.
          if (f > 0 && clarity >= CLARITY_MIN) {
            sawSignal = true;
            // Note mode keeps heavier smoothing (steady-note focus);
            // tuner is lighter so the needle feels snappy.
            const smoothing = mode === "note" ? 0.85 : 0.5;
            const next =
              smoothedPitchRef.current > 0
                ? smoothedPitchRef.current * smoothing + f * (1 - smoothing)
                : f;
            emitPitch(next);

            if (mode === "note") {
              const smoothed = smoothedPitchRef.current;
              const { midi } = freqToNote(smoothed);
              const hold = holdRef.current;
              // Vibrato-tolerant lock: keep the current hold as long as the
              // detected pitch stays within ±0.6 semitones of the hold's
              // center frequency, even if the rounded MIDI differs.
              const withinTolerance =
                hold.startTs > 0 &&
                hold.freq > 0 &&
                Math.abs(12 * Math.log2(smoothed / hold.freq)) <= HOLD_TOLERANCE_SEMITONES;
              if (withinTolerance) {
                // Nudge the center slightly toward the new sample so slow
                // drift is tracked, but keep midi/startTs pinned.
                hold.freq = hold.freq * 0.9 + smoothed * 0.1;
              } else {
                hold.midi = midi;
                hold.freq = smoothed;
                hold.startTs = now;
              }
              if (now - hold.startTs >= HOLD_LOCK_MS) {
                setHeldNote({ midi: hold.midi, freq: hold.freq });
              }
            }
          } else {
            // No confident pitch: drop the reading immediately so the needle
            // eases back to center instead of freezing on a stale value.
            if (smoothedPitchRef.current > 0) {
              emitPitch(-1);
            }
            if (mode === "note") {
              const silenceMs = now - lastSignalAtRef.current;
              if (silenceMs > NOTE_RELEASE_MS) {
                if (holdRef.current.midi !== -1) {
                  holdRef.current = { midi: -1, freq: -1, startTs: 0 };
                }
                setHeldNote((h) => (h ? null : h));
              }
            }
          }
        }
      } else if (mode === "chord") {
        const spec = engine.getFrequencyData();
        const timeBuf = engine.getTimeDomain();
        let rms = 0;
        if (timeBuf) {
          for (let i = 0; i < timeBuf.length; i++) rms += timeBuf[i] * timeBuf[i];
          rms = Math.sqrt(rms / timeBuf.length);
        }
        if (spec && rms > 0.015) {
          sawSignal = true;
          const chroma = computeChroma(spec, engine.sampleRate, engine.fftSize);
          const s = chromaSmoothedRef.current;
          for (let i = 0; i < 12; i++) s[i] = s[i] * 0.7 + chroma[i] * 0.3;
          const guess = bestChord(s);
          if (guess) setChord(guess);
        } else {
          const silenceMs = now - lastSignalAtRef.current;
          const s = chromaSmoothedRef.current;
          // Short silence (~130ms): decay smoothing toward zero so the next
          // strum starts clean.
          if (silenceMs > CHORD_DECAY_MS) {
            for (let i = 0; i < 12; i++) s[i] *= 0.85;
          }
          // Sustained silence (~1.5s): clear any stale chord display.
          if (silenceMs > CHORD_CLEAR_MS) {
            for (let i = 0; i < 12; i++) s[i] = 0;
            setChord((c) => (c ? null : c));
          }
        }
      }

      // Idle auto-pause: ~20s of continuous silence -> drop to low-power watcher.
      if (sawSignal) {
        lastSignalAtRef.current = now;
      } else if (now - lastSignalAtRef.current > IDLE_PAUSE_MS) {
        setPaused(true);
        return; // stop scheduling frames; effect will re-run in paused branch
      }

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [running, mode, paused, emitPitch]);

  useEffect(() => () => engineRef.current?.stop(), []);

  return { running, paused, error, pitchStore, heldNote, chord, start, stop };
}
