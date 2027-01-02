import { useCallback, useEffect, useRef, useState } from "react";
import { CHORD_CONFIDENCE_THRESHOLD } from "../components/chord-card";
import { AudioEngine, CLARITY_MIN, freqToNote } from "../lib/audio-engine";
import { CHORD_SCORE_COUNT, type ChordGuess, readChord } from "../lib/chord-model";
import { A4_DEFAULT, toA440 } from "../lib/concert-pitch";
import { hear, type Heard, type HearJob } from "../lib/hear";
import { createHearing } from "../lib/hearing";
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
export type ChordReading = ChordGuess;
export type AudioSource = Pick<
  AudioEngine,
  "getTimeDomain" | "getFrequencyData" | "sampleRate" | "fftSize"
>;

/** What has to be worked out before a step. Null when there is no sound yet. */
export function jobFor(engine: AudioSource, mode: Mode, a4: number): HearJob | null {
  const { sampleRate, fftSize } = engine;
  if (mode === "chord") {
    const spectrum = engine.getFrequencyData();
    return spectrum && { want: "chord", spectrum, sampleRate, fftSize, a4 };
  }
  const samples = engine.getTimeDomain();
  return samples && { want: "pitch", samples, sampleRate };
}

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
  const [hearing] = useState(() => createHearing());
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
    let listening = true;
    const loop = () => {
      const engine = keeper.engine();
      if (!listening || !engine) return;
      rafRef.current = requestAnimationFrame(loop);
      // Still working on the last moment: skip this one, never queue.
      if (hearing.busy()) return;
      const now = performance.now();
      const job = jobFor(engine, mode, a4);
      if (!job) return;
      hearing.ask(job, (heard) => {
        // The answer can come after a mode change or a pause. Then it is old.
        if (!listening) return;
        listening = core.step(engine, mode, now, isReferenceToneAudible(now), a4, heard);
      });
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      listening = false;
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
    // a4 is in the deps so a change reaches step on the next frame. Only the
    // animation loop restarts here; the keeper is untouched, so the microphone
    // keeps running.
  }, [core, hearing, keeper, running, mode, paused, a4]);

  useEffect(() => () => hearing.close(), [hearing]);

  return { running, wanted, paused, error, pitchStore, heldNote, chord, start, stop };
}

// Low enough that soft playing wakes the app, above a quiet room.
export const WAKE_RMS = 0.006;
const IDLE_PAUSE_MS = 20_000;
const NOTE_RELEASE_MS = 2_000;
const CHORD_DECAY_MS = 130;
const CHORD_CLEAR_MS = 1_500;
// Quieter than this counts as silence in chord mode. The model says "no chord"
// for noise, so the gate can let soft playing through.
const CHORD_RMS_MIN = 0.006;
// The scores of the last moments are averaged over about this long, whatever
// the frame rate of the screen.
const CHORD_SMOOTH_TAU_MS = 80;
// Skip the pick attack and most of a slow strum before listening for a chord.
const CHORD_SETTLE_MS = 60;
// Hysteresis band below CHORD_CONFIDENCE_THRESHOLD so a steady chord does not
// flicker to "Not sure" on small dips in confidence.
const CHORD_HYSTERESIS = 0.1;
// Clamp frame delta so a backgrounded tab does not cause wild jumps.
const MAX_DT_MS = 250;
const HOLD_LOCK_MS = 100;
const HOLD_TOLERANCE_SEMITONES = 0.6;
// A name stays this long after the sound gets unclear, so a chord that fades
// does not turn into a question mark at once.
const CHORD_DOUBT_MS = 300;
// A new name has to hold this long before it replaces one on screen. While one
// chord rings into the next, the mix of both can sound like a third.
const CHORD_CHANGE_MS = 100;
// The bass has to stay the same this long before the note after the slash
// changes. Without it the name flips between C and C/G.
const BASS_STEADY_MS = 200;
// Sound, but no chord in it: the screen says it is not sure.
const NOT_A_CHORD: ChordReading = { label: "", confidence: 0, bass: null, also: [] };
const EMPTY_HOLD = { midi: -1, freq: -1, startTs: 0 };

function chordRootPrefix(label: string): string {
  return label.length >= 2 && label[1] === "#" ? label.slice(0, 2) : label.slice(0, 1);
}

function isPowerLabel(label: string): boolean {
  return /^[A-G]#?5$/.test(label);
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

// Mains hum sits on 50 or 60 Hz, or twice that, almost to the cent. A tuned
// string is never that close: the nearest notes are 35 and 49 cents away.
const MAINS_HZ = [50, 60, 100, 120];
const MAINS_CENTS = 6;

export function isMainsHum(freq: number): boolean {
  return MAINS_HZ.some((hz) => semitonesApart(freq, hz) * 100 <= MAINS_CENTS);
}

function bufferRms(buf: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  return Math.sqrt(sum / buf.length);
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
  const scores = new Float32Array(CHORD_SCORE_COUNT);
  let hasChord = false;
  let lastChordStepAt = 0;
  let inChordSound = false;
  let hasScores = false;
  let strumStartAt = 0;
  let shownLabel: string | null = null;
  let doubtSince: number | null = null;
  let strumFullRoot: string | null = null;
  let thirdlessSince: number | null = null;
  let shownBass: string | null = null;
  let bassHeard: string | null = null;
  let bassSince = 0;
  let nextLabel: string | null = null;
  let nextSince = 0;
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
  // What the screen shows for a reading. Nothing is sent when this stays the
  // same, so a ringing chord does not redraw the page sixty times a second.
  const chordKey = (next: ChordReading | null): string | null => {
    if (next === null) return null;
    if (next.confidence < CHORD_CONFIDENCE_THRESHOLD) return "unsure";
    return `show:${next.label}/${next.bass ?? ""}`;
  };

  const setChordState = (next: ChordReading | null) => {
    hasChord = next !== null;
    emittedKey = chordKey(next);
    shownBass = next?.bass ?? null;
    onChord(next);
  };

  const emitChordIfChanged = (next: ChordReading | null) => {
    if (chordKey(next) !== emittedKey) setChordState(next);
  };

  const resetChordState = () => {
    lastChordStepAt = 0;
    inChordSound = false;
    hasScores = false;
    strumStartAt = 0;
    shownLabel = null;
    doubtSince = null;
    strumFullRoot = null;
    thirdlessSince = null;
    shownBass = null;
    bassHeard = null;
    bassSince = 0;
    nextLabel = null;
    nextSince = 0;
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
    // Worked out ahead of time by the worker. Worked out here when missing.
    heard?: Heard,
  ): boolean => {
    const listen = (): Heard | null => {
      if (heard) return heard;
      const job = jobFor(engine, mode, a4);
      return job && hear(job);
    };
    // The mic hears the app's own reference tone, which always reads as in
    // tune. Show nothing until it has faded (DE-66).
    if (ownTone) {
      if (smoothedPitch > 0) emitPitch(-1);
      lastSignalAt = now;
      return true;
    }

    let sawSignal = false;

    if (mode === "tuner" || mode === "note") {
      const pitch = listen()?.pitch;
      if (pitch) {
        const { freq: f, clarity } = pitch;
        if (f > 0 && clarity >= CLARITY_MIN && !isMainsHum(f)) {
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
      const timeBuf = engine.getTimeDomain();
      const rms = timeBuf ? bufferRms(timeBuf) : 0;
      if (rms > CHORD_RMS_MIN) {
        sawSignal = true;
        if (!inChordSound) {
          inChordSound = true;
          strumStartAt = now;
          hasScores = false;
        }
        if (now - strumStartAt >= CHORD_SETTLE_MS) {
          const scoresNow = listen()?.scores;
          if (scoresNow) {
            const keep = hasScores ? Math.exp(-dt / CHORD_SMOOTH_TAU_MS) : 0;
            for (let i = 0; i < scores.length; i++) {
              scores[i] = scores[i] * keep + scoresNow[i] * (1 - keep);
            }
            hasScores = true;
          }

          if (hasScores) {
            const guess = readChord(scores);
            const keepThreshold = CHORD_CONFIDENCE_THRESHOLD - CHORD_HYSTERESIS;
            if (guess === null || !isThirdless(guess.label)) thirdlessSince = null;
            else if (thirdlessSince === null) thirdlessSince = now;
            if (guess && thirdlessSince !== null && now - thirdlessSince < THIRDLESS_WAIT_MS) {
              guess.confidence = 0;
            }
            if (guess) {
              if (guess.bass !== bassHeard || bassSince === 0) {
                bassHeard = guess.bass;
                bassSince = now;
              }
              if (now - bassSince < BASS_STEADY_MS) {
                guess.bass = guess.label === shownLabel ? shownBass : null;
              }
            }
            if ((guess?.label ?? null) !== nextLabel) {
              nextLabel = guess?.label ?? null;
              nextSince = now;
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
              doubtSince = null;
              if (guess.confidence >= CHORD_CONFIDENCE_THRESHOLD) emitChordIfChanged(guess);
            } else if (
              guess !== null &&
              guess.confidence >= CHORD_CONFIDENCE_THRESHOLD &&
              (shownLabel === null || now - nextSince >= CHORD_CHANGE_MS)
            ) {
              shownLabel = guess.label;
              doubtSince = null;
              if (!isPowerLabel(guess.label)) {
                strumFullRoot = chordRootPrefix(guess.label);
              }
              emitChordIfChanged(guess);
            } else if (shownLabel !== null && now - (doubtSince ??= now) < CHORD_DOUBT_MS) {
              // Wait and see.
            } else {
              shownLabel = null;
              doubtSince = null;
              emitChordIfChanged(guess ?? NOT_A_CHORD);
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
  return { pitchStore, syncMode, step, resetAll, resume, getHold };
}
