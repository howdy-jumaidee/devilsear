import { useCallback, useEffect, useRef, useState } from "react";
import { CHORD_CONFIDENCE_THRESHOLD } from "../components/chord-card";
import {
  analyzeChordSpectrum,
  AudioEngine,
  autoCorrelate,
  bestChord,
  CLARITY_MIN,
  freqToNote,
} from "../lib/audio-engine";
import { A4_DEFAULT, toA440 } from "../lib/concert-pitch";
import type { MicError } from "../lib/mic-errors";
import { createMicKeeper } from "../lib/mic-keeper";
import type { Mode } from "../lib/presets";
import { isReferenceToneAudible } from "../lib/reference-tone";
import { keepScreenAwake } from "../lib/screen-awake";

export type PitchStore = {
  get: () => number;
  subscribe: (fn: (pitch: number) => void) => () => void;
};

export type HeldNote = { midi: number; freq: number };
export type ChordReading = { label: string; confidence: number };
export type AudioSource = Pick<
  AudioEngine,
  "getTimeDomain" | "getFrequencyData" | "sampleRate" | "fftSize"
>;

export function useListener(mode: Mode, a4: number = A4_DEFAULT) {
  const [running, setRunning] = useState(false);
  const [wanted, setWanted] = useState(true);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState<MicError | null>(null);
  const rafRef = useRef<number | null>(null);
  const [heldNote, setHeldNote] = useState<HeldNote | null>(null);
  const [chord, setChord] = useState<ChordReading | null>(null);
  const [core] = useState(() =>
    createListenerCore(mode, setHeldNote, setChord, () => setPaused(true)),
  );
  const [keeper] = useState(() =>
    createMicKeeper({
      createEngine: () => new AudioEngine(),
      onLive: (live) => {
        setRunning(live);
        if (!live) {
          // Drop paused state and readings so no old note stays on screen.
          setPaused(false);
          core.resetAll();
        }
      },
      onWanted: setWanted,
      onError: setError,
    }),
  );
  const { pitchStore } = core;

  const start = useCallback(() => keeper.start(), [keeper]);
  const stop = useCallback(() => keeper.stop(), [keeper]);

  useEffect(() => keeper.attach(), [keeper]);

  useEffect(() => {
    core.syncMode(mode, running);
  }, [core, mode, running]);

  // While the mic is on, the screen stays on. paused does not matter: the mic
  // still listens while the tuner rests.
  useEffect(() => {
    if (!running) return;
    return keepScreenAwake();
  }, [running]);

  // Main animation loop (with idle auto-pause)
  useEffect(() => {
    if (!running) return;
    if (paused) {
      const iv = setInterval(() => {
        const buf = keeper.engine()?.getTimeDomain();
        if (buf && bufferRms(buf) > WAKE_RMS) {
          core.resume(performance.now(), true);
          setPaused(false);
        }
      }, 250);
      return () => clearInterval(iv);
    }

    core.resume(performance.now());
    const loop = () => {
      const engine = keeper.engine();
      const now = performance.now();
      if (!engine || !core.step(engine, mode, now, isReferenceToneAudible(now), a4)) return;
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
    // a4 is in the deps so a change reaches step on the next frame. Only the
    // animation loop restarts here; the keeper is untouched, so the microphone
    // keeps running.
  }, [core, keeper, running, mode, paused, a4]);

  return { running, wanted, paused, error, pitchStore, heldNote, chord, start, stop };
}

// Low enough that soft playing wakes the app, above a quiet room.
export const WAKE_RMS = 0.006;
const IDLE_PAUSE_MS = 20_000;
const NOTE_RELEASE_MS = 2_000;
const CHORD_DECAY_MS = 130;
const CHORD_CLEAR_MS = 1_500;
// Time constants for chord smoothing and silence decay, so chord mode behaves
// the same at any screen refresh rate. The 8192 sample FFT already spans
// ~186 ms, so a short 25 ms chroma smoother steadies jitter without adding lag.
const CHROMA_SMOOTH_TAU_MS = 25;
const CHORD_DECAY_TAU_MS = 100;
// Wait past the initial pick attack and slow strum before naming a chord, and
// skip the attack frames so they do not pollute the smoothed chroma.
const CHORD_SETTLE_MS = 60;
// Cosine similarity between the new chroma frame and the smoothed chroma below
// which the sound has clearly changed (distinct triads share at most 2/3, and
// a fifth change like C to G shares 1/3).
const CHORD_CHANGE_SIM = 0.55;
// Hysteresis band below CHORD_CONFIDENCE_THRESHOLD so a steady chord does not
// flicker to "Not sure" on small dips in confidence.
const CHORD_HYSTERESIS = 0.04;
// Clamp frame delta so a backgrounded tab does not cause wild jumps.
const MAX_DT_MS = 250;
const HOLD_LOCK_MS = 100;
const HOLD_TOLERANCE_SEMITONES = 0.6;
const EMPTY_HOLD = { midi: -1, freq: -1, startTs: 0 };

function chordRootPrefix(label: string): string {
  return label.length >= 2 && label[1] === "#" ? label.slice(0, 2) : label.slice(0, 1);
}

function isPowerLabel(label: string): boolean {
  return label.endsWith("5");
}

// Power and sus chords say that the third is missing. It is often just quiet,
// or late in a slow strum, so they have to wait a little longer to be named.
const THIRDLESS_WAIT_MS = 150;

function isThirdless(label: string): boolean {
  return isPowerLabel(label) || label.includes("sus");
}

function semitonesApart(a: number, b: number): number {
  return Math.abs(12 * Math.log2(a / b));
}

function bufferRms(buf: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  return Math.sqrt(sum / buf.length);
}

function chromaSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < 12; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA * normB);
  return denom > 0 ? dot / denom : 0;
}

export function createListenerCore(
  initialMode: Mode,
  onHeldNote: (note: HeldNote | null) => void,
  onChord: (chord: ChordReading | null) => void,
  onPause: () => void,
) {
  let prevMode: Mode = initialMode;
  let lastSignalAt = 0;
  let smoothedPitch = -1;
  let jumpTo = -1;
  const listeners = new Set<(pitch: number) => void>();
  let hold = { ...EMPTY_HOLD };
  let lastHeld: HeldNote | null = null;
  const chromaSmoothed = new Array<number>(12).fill(0);
  const bassSmoothed = new Array<number>(12).fill(0);
  let singleNoteSmoothed = 0;
  let hasChord = false;
  let lastChordStepAt = 0;
  let inChordSound = false;
  let hasChroma = false;
  let strumStartAt = 0;
  let shownLabel: string | null = null;
  let strumFullRoot: string | null = null;
  let thirdlessSince: number | null = null;
  let emittedKey: string | null = null;

  const emitPitch = (value: number) => {
    smoothedPitch = value;
    if (value <= 0) jumpTo = -1;
    for (const fn of listeners) fn(value);
  };

  // Small moves are smoothed. A jump to another note is not: smoothing it would
  // glide through, and name, every semitone on the way (DE-28). Two readings in
  // a row have to agree on the new note, so one stray frame changes nothing.
  const followPitch = (f: number, smoothing: number): number => {
    if (smoothedPitch <= 0) return f;
    if (semitonesApart(f, smoothedPitch) <= HOLD_TOLERANCE_SEMITONES) {
      jumpTo = -1;
      return smoothedPitch * smoothing + f * (1 - smoothing);
    }
    const agreed = jumpTo > 0 && semitonesApart(f, jumpTo) <= HOLD_TOLERANCE_SEMITONES;
    jumpTo = agreed ? -1 : f;
    return agreed ? f : smoothedPitch;
  };

  const pitchStore: PitchStore = {
    get: () => smoothedPitch,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };

  const setHeld = (next: HeldNote | null) => {
    lastHeld = next;
    onHeldNote(next);
  };
  const setChordState = (next: ChordReading | null) => {
    hasChord = next !== null;
    emittedKey =
      next === null
        ? null
        : next.confidence >= CHORD_CONFIDENCE_THRESHOLD
          ? `show:${next.label}`
          : "unsure";
    onChord(next);
  };

  const emitChordIfChanged = (next: ChordReading | null) => {
    const nextKey =
      next === null
        ? null
        : next.confidence >= CHORD_CONFIDENCE_THRESHOLD
          ? `show:${next.label}`
          : "unsure";
    if (nextKey === emittedKey) return;
    setChordState(next);
  };

  const resetChordState = () => {
    chromaSmoothed.fill(0);
    bassSmoothed.fill(0);
    singleNoteSmoothed = 0;
    lastChordStepAt = 0;
    inChordSound = false;
    hasChroma = false;
    strumStartAt = 0;
    shownLabel = null;
    strumFullRoot = null;
    thirdlessSince = null;
  };

  const resetModeState = () => {
    emitPitch(-1);
    hold = { ...EMPTY_HOLD };
    setHeld(null);
    resetChordState();
    setChordState(null);
  };

  const syncMode = (nextMode: Mode, running: boolean): boolean => {
    if (nextMode === prevMode) return false;
    prevMode = nextMode;
    if (running) resetModeState();
    return true;
  };

  const step = (
    engine: AudioSource,
    mode: Mode,
    now: number,
    ownTone = false,
    a4: number = A4_DEFAULT,
  ): boolean => {
    // The mic hears the app's own reference tone, which always reads as in
    // tune. Show nothing until it has faded (DE-66).
    if (ownTone) {
      if (smoothedPitch > 0) emitPitch(-1);
      lastSignalAt = now;
      return true;
    }

    let sawSignal = false;

    if (mode === "tuner" || mode === "note") {
      const buf = engine.getTimeDomain();
      if (buf) {
        const { freq: f, clarity } = autoCorrelate(buf, engine.sampleRate);
        if (f > 0 && clarity >= CLARITY_MIN) {
          sawSignal = true;
          const next = followPitch(f, mode === "note" ? 0.85 : 0.5);
          emitPitch(next);

          if (mode === "note") {
            // The engine names notes in A440. Scale the real frequency to
            // A440 before naming it, so a real 442 Hz at concert pitch 442
            // is named A. The held frequency stays the real one, for the Hz
            // on screen.
            const { midi } = freqToNote(toA440(next, a4));
            const withinTolerance =
              hold.startTs > 0 &&
              hold.freq > 0 &&
              semitonesApart(next, hold.freq) <= HOLD_TOLERANCE_SEMITONES;
            if (withinTolerance) {
              hold.freq = hold.freq * 0.9 + next * 0.1;
              // The name follows the held frequency. A hold that starts mid
              // glide between two notes would otherwise keep the semitone it
              // passed first (DE-28 lead).
              hold.midi = freqToNote(toA440(hold.freq, a4)).midi;
            } else hold = { midi, freq: next, startTs: now };

            const heldChanged =
              !lastHeld || lastHeld.midi !== hold.midi || Math.abs(hold.freq - lastHeld.freq) > 1;
            if (now - hold.startTs >= HOLD_LOCK_MS && heldChanged) {
              setHeld({ midi: hold.midi, freq: hold.freq });
            }
          }
        } else {
          if (smoothedPitch > 0) emitPitch(-1);
          if (mode === "note" && now - lastSignalAt > NOTE_RELEASE_MS) {
            if (hold.midi !== -1) hold = { ...EMPTY_HOLD };
            if (lastHeld !== null) setHeld(null);
          }
        }
      }
    } else if (mode === "chord") {
      const dt = lastChordStepAt > 0 ? Math.max(0, Math.min(now - lastChordStepAt, MAX_DT_MS)) : 0;
      lastChordStepAt = now;
      const spec = engine.getFrequencyData();
      const timeBuf = engine.getTimeDomain();
      const rms = timeBuf ? bufferRms(timeBuf) : 0;
      if (spec && rms > 0.015) {
        sawSignal = true;
        if (!inChordSound) {
          inChordSound = true;
          strumStartAt = now;
          hasChroma = false;
        }
        if (now - strumStartAt >= CHORD_SETTLE_MS) {
          // analyzeChordSpectrum works out each bin's frequency as
          // k * sampleRate / fftSize and names it in A440. Passing
          // sampleRate * 440 / a4 scales every bin's frequency by 440 / a4,
          // so a chord played at a different concert pitch still lands on the
          // right pitch classes. The engine and its own sample rate are
          // untouched.
          const { chroma, bass, singleNoteRatio } = analyzeChordSpectrum(
            spec,
            (engine.sampleRate * A4_DEFAULT) / a4,
            engine.fftSize,
          );
          const changed = hasChroma && chromaSimilarity(chroma, chromaSmoothed) < CHORD_CHANGE_SIM;
          if (!hasChroma || changed) {
            // Fresh strum or sharp chord change: replace the smoothed chroma
            // instead of blending old and new into a phantom third chord.
            for (let i = 0; i < 12; i++) {
              chromaSmoothed[i] = chroma[i];
              bassSmoothed[i] = bass[i];
            }
            singleNoteSmoothed = singleNoteRatio;
            hasChroma = true;
            if (changed && shownLabel !== null) {
              // Drop the old name promptly and let the new strum settle.
              shownLabel = null;
              strumFullRoot = null;
              strumStartAt = now;
              hasChroma = false;
              emitChordIfChanged(null);
            } else if (changed) {
              strumFullRoot = null;
            }
          } else {
            const decay = dt > 0 ? Math.exp(-dt / CHROMA_SMOOTH_TAU_MS) : 0;
            for (let i = 0; i < 12; i++) {
              chromaSmoothed[i] = chromaSmoothed[i] * decay + chroma[i] * (1 - decay);
              bassSmoothed[i] = bassSmoothed[i] * decay + bass[i] * (1 - decay);
            }
            singleNoteSmoothed = singleNoteSmoothed * decay + singleNoteRatio * (1 - decay);
          }

          if (hasChroma) {
            const guess = bestChord(chromaSmoothed, {
              bass: bassSmoothed,
              singleNoteRatio: singleNoteSmoothed,
            });
            const keepThreshold = CHORD_CONFIDENCE_THRESHOLD - CHORD_HYSTERESIS;
            if (guess === null || !isThirdless(guess.label)) thirdlessSince = null;
            else if (thirdlessSince === null) thirdlessSince = now;
            if (guess && thirdlessSince !== null && now - thirdlessSince < THIRDLESS_WAIT_MS) {
              guess.confidence = 0;
            }
            const isDecayToPower =
              strumFullRoot !== null &&
              guess !== null &&
              isPowerLabel(guess.label) &&
              chordRootPrefix(guess.label) === strumFullRoot;
            if (isDecayToPower) {
              // High strings decay faster than the bass root and fifth; once a
              // fuller chord on this root has been heard in the same sound, do
              // not downgrade it to its power chord skeleton.
            } else if (
              shownLabel !== null &&
              guess !== null &&
              guess.label === shownLabel &&
              guess.confidence >= keepThreshold
            ) {
              // Keep the current chord up through small confidence dips.
            } else if (guess !== null && guess.confidence >= CHORD_CONFIDENCE_THRESHOLD) {
              shownLabel = guess.label;
              if (!isPowerLabel(guess.label)) {
                strumFullRoot = chordRootPrefix(guess.label);
              }
              emitChordIfChanged(guess);
            } else {
              shownLabel = null;
              emitChordIfChanged(guess);
            }
          }
        }
      } else {
        const silenceMs = now - lastSignalAt;
        if (silenceMs > CHORD_CLEAR_MS) {
          resetChordState();
          if (hasChord) setChordState(null);
        } else if (silenceMs > CHORD_DECAY_MS) {
          inChordSound = false;
          strumFullRoot = null;
          const silenceDecay = dt > 0 ? Math.exp(-dt / CHORD_DECAY_TAU_MS) : 1;
          for (let i = 0; i < 12; i++) {
            chromaSmoothed[i] *= silenceDecay;
            bassSmoothed[i] *= silenceDecay;
          }
        }
      }
    }

    if (sawSignal) lastSignalAt = now;
    else if (now - lastSignalAt > IDLE_PAUSE_MS) {
      onPause();
      return false;
    }
    return true;
  };

  const resetAll = () => {
    lastSignalAt = 0;
    resetModeState();
  };
  const resume = (now: number, resetPitch = false) => {
    lastSignalAt = now;
    lastChordStepAt = 0;
    if (resetPitch) smoothedPitch = -1;
  };
  const getHold = () => ({ ...hold });
  const getChroma = () => [...chromaSmoothed];

  return { pitchStore, syncMode, step, resetAll, resume, getHold, getChroma };
}
