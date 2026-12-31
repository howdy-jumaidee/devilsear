import { useEffect, useMemo, useRef, useState } from "react";
import { freqToNote, noteToFreq, NOTE_NAMES } from "../lib/audio-engine";
import { A4_DEFAULT, clampA4, toA440 } from "../lib/concert-pitch";
import type { Preset } from "../lib/presets";
import type { PitchStore } from "./use-listener";

export type CentsBand = "flat" | "little-flat" | "in" | "little-sharp" | "sharp";

export type TunerFine = {
  cents: number | null;
  hz: number | null;
};

export type TunerFineStore = {
  get: () => TunerFine;
  subscribe: (fn: (fine: TunerFine) => void) => () => void;
};

export type TunerCoarse = {
  state: "idle" | "off" | "in";
  name: string | null;
  octave: number | null;
  targetMidi: number | null;
  band: CentsBand | null;
};

export type TunerReading = TunerCoarse & {
  fine: TunerFineStore;
};

const IDLE_COARSE: TunerCoarse = {
  state: "idle",
  name: null,
  octave: null,
  targetMidi: null,
  band: null,
};

const IDLE_FINE: TunerFine = {
  cents: null,
  hz: null,
};

function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// A string turns green within 3 cents and stays green until it is more than 5
// off. With one limit for both, a held string near the edge would blink.
const IN_TUNE_CENTS = 3;
const STAYS_IN_TUNE_CENTS = 5;
// Readings in the running median, about 0.1 s of sound at 60 frames a second.
const MEDIAN_FRAMES = 7;

export function bandFor(cents: number, wasInTune = false): CentsBand {
  if (Math.abs(cents) <= (wasInTune ? STAYS_IN_TUNE_CENTS : IN_TUNE_CENTS)) return "in";
  if (cents < -15) return "flat";
  if (cents < 0) return "little-flat";
  if (cents > 15) return "sharp";
  return "little-sharp";
}

function coarseEqual(a: TunerCoarse, b: TunerCoarse): boolean {
  return (
    a.state === b.state &&
    a.name === b.name &&
    a.octave === b.octave &&
    a.targetMidi === b.targetMidi &&
    a.band === b.band
  );
}

function fineEqual(a: TunerFine, b: TunerFine): boolean {
  return a.cents === b.cents && a.hz === b.hz;
}

/**
 * Stateful tuner computation run inside the pitch store subscriber: target
 * lock with hysteresis, running median, and cents maths. Identical maths to
 * the previous render-time hook, without triggering React renders per frame.
 */
export function createTunerTracker(
  initialPreset: Preset,
  onCoarseChange: (next: TunerCoarse) => void,
  initialA4: number = A4_DEFAULT,
) {
  let preset = initialPreset;
  let a4 = clampA4(initialA4);
  let lock: number | null = null;
  let history: number[] = [];
  let coarse: TunerCoarse = IDLE_COARSE;
  let fine: TunerFine = IDLE_FINE;
  const fineListeners = new Set<(next: TunerFine) => void>();

  const fineStore: TunerFineStore = {
    get: () => fine,
    subscribe: (fn) => {
      fineListeners.add(fn);
      return () => {
        fineListeners.delete(fn);
      };
    },
  };

  const emitFine = (next: TunerFine) => {
    if (fineEqual(fine, next)) return;
    fine = next;
    for (const fn of fineListeners) fn(next);
  };

  const emitCoarse = (next: TunerCoarse) => {
    if (coarseEqual(coarse, next)) return;
    coarse = next;
    onCoarseChange(next);
  };

  const setPreset = (nextPreset: Preset): boolean => {
    if (nextPreset.id === preset.id) {
      preset = nextPreset;
      return false;
    }
    // Preset changed: drop the lock and the history so the nearest string
    // of the new preset wins and the next note starts clean.
    preset = nextPreset;
    lock = null;
    history = [];
    return true;
  };

  const setA4 = (nextA4: number): boolean => {
    const clamped = clampA4(nextA4);
    if (clamped === a4) return false;
    a4 = clamped;
    // A new concert pitch changes every cents reading, so the median history
    // is meaningless and starts clean. The string lock stays: the player is
    // still tuning the same string.
    history = [];
    return true;
  };

  const update = (pitch: number) => {
    // The engine counts in A440. Scale the real frequency to A440 before the
    // note and the cents are worked out, so a real 442 Hz at concert pitch
    // 442 reads as A4 in tune. The Hz on screen stays the real frequency.
    const scaled = pitch > 0 ? toA440(pitch, a4) : pitch;
    const detected = scaled > 0 ? freqToNote(scaled) : null;

    // Hysteresis: keep the previously locked target unless another string is
    // clearly closer, so a string being tuned far from pitch doesn't flip
    // mid-tune to a neighbor.
    let targetMidi: number | null = null;
    if (detected) {
      if (preset.id === "chroma" || preset.strings.length === 0) {
        targetMidi = detected.midi;
      } else {
        const detectedPos = detected.midi + detected.cents / 100;
        let nearest = preset.strings[0];
        let nearestDist = Infinity;
        for (const s of preset.strings) {
          const d = Math.abs(detectedPos - s.midi);
          if (d < nearestDist) {
            nearestDist = d;
            nearest = s;
          }
        }
        const locked = lock;
        const lockedStillValid = locked != null && preset.strings.some((s) => s.midi === locked);
        if (!lockedStillValid) {
          lock = nearest.midi;
          targetMidi = nearest.midi;
        } else {
          const lockedDist = Math.abs(detectedPos - locked);
          // The margin is half the distance between the locked string and the
          // nearest one, never more than 1.5 semitones. Close neighbours need
          // a smaller margin: in DADGAD the G and A strings are two semitones
          // apart, and with the old flat 1.5 margin an A string 30 cents flat
          // would keep reading as G, sharp, with advice to tune down. Strings
          // three or more apart keep the old 1.5 semitone margin.
          const margin = Math.min(1.5, Math.abs(locked - nearest.midi) / 2);
          // Switch only if the new candidate is clearly closer.
          if (lockedDist - nearestDist > margin) {
            lock = nearest.midi;
            targetMidi = nearest.midi;
          } else {
            targetMidi = locked;
          }
        }
      }
    }

    if (!detected) {
      // No active detection: clear history so the next note starts clean.
      history = [];
      emitFine(IDLE_FINE);
      emitCoarse(IDLE_COARSE);
      return;
    }

    const name = targetMidi != null ? NOTE_NAMES[(targetMidi + 1200) % 12] : detected.name;
    const octave = targetMidi != null ? Math.floor(targetMidi / 12) - 1 : detected.octave;

    // Running median on cents: rejects stray frames and steadies a held string.
    // A new target starts clean, or the old string would slow it down.
    const newTarget = coarse.targetMidi !== targetMidi;
    if (newTarget) history = [];
    let cents: number | null = null;
    if (targetMidi != null) {
      const rawCents = 1200 * Math.log2(scaled / noteToFreq(targetMidi));
      history.push(rawCents);
      if (history.length > MEDIAN_FRAMES) history.shift();
      cents = Math.max(-50, Math.min(50, Math.round(median(history))));
    }

    const band = cents == null ? null : bandFor(cents, !newTarget && coarse.state === "in");
    emitFine({ cents, hz: pitch });
    emitCoarse({
      state: band == null ? "idle" : band === "in" ? "in" : "off",
      name,
      octave,
      targetMidi,
      band,
    });
  };

  return { fineStore, setPreset, setA4, update };
}

/**
 * Subscribes to the pitch store outside React render. React state updates
 * only when coarse words or colours change; fine cents and Hz flow through
 * `reading.fine` straight to the meter DOM.
 */
export function useTunerReading(
  pitchStore: PitchStore,
  preset: Preset,
  a4: number = A4_DEFAULT,
): TunerReading {
  const [coarse, setCoarse] = useState<TunerCoarse>(IDLE_COARSE);
  const [tracker] = useState(() => createTunerTracker(preset, setCoarse, a4));
  const lastPitchRef = useRef<number>(-1);

  useEffect(() => {
    const presetChanged = tracker.setPreset(preset);
    // A new concert pitch re-reads the current pitch at once, with a clean
    // history and the string lock kept.
    const a4Changed = tracker.setA4(a4);
    const currentPitch = pitchStore.get();
    if (presetChanged || a4Changed || currentPitch !== lastPitchRef.current) {
      lastPitchRef.current = currentPitch;
      tracker.update(currentPitch);
    }
    return pitchStore.subscribe((nextPitch) => {
      lastPitchRef.current = nextPitch;
      tracker.update(nextPitch);
    });
  }, [pitchStore, preset, a4, tracker]);

  return useMemo<TunerReading>(() => ({ ...coarse, fine: tracker.fineStore }), [coarse, tracker]);
}
