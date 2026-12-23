import { useEffect, useMemo, useRef, useState } from "react";
import { freqToNote, noteToFreq, NOTE_NAMES } from "../lib/audio-engine";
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

export function bandFor(cents: number): CentsBand {
  if (Math.abs(cents) <= 5) return "in";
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
 * lock with hysteresis, median of three, and cents maths. Identical maths to
 * the previous render-time hook, without triggering React renders per frame.
 */
export function createTunerTracker(
  initialPreset: Preset,
  onCoarseChange: (next: TunerCoarse) => void,
) {
  let preset = initialPreset;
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

  const update = (pitch: number) => {
    const detected = pitch > 0 ? freqToNote(pitch) : null;

    // Hysteresis: keep the previously locked target unless another string is
    // clearly closer (by > ~1.5 semitones margin), so a string being tuned far
    // from pitch doesn't flip mid-tune to a neighbor.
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
          // Switch only if the new candidate is clearly closer.
          if (lockedDist - nearestDist > 1.5) {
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

    // Light median-of-3 on cents to reject single-frame outliers.
    let cents: number | null = null;
    if (targetMidi != null) {
      const rawCents = 1200 * Math.log2(pitch / noteToFreq(targetMidi));
      history.push(rawCents);
      if (history.length > 3) history.shift();
      cents = Math.max(-50, Math.min(50, Math.round(median(history))));
    }

    const inTune = cents != null && Math.abs(cents) <= 5;
    emitFine({ cents, hz: pitch });
    emitCoarse({
      state: cents == null ? "idle" : inTune ? "in" : "off",
      name,
      octave,
      targetMidi,
      band: cents == null ? null : bandFor(cents),
    });
  };

  return { fineStore, setPreset, update };
}

/**
 * Subscribes to the pitch store outside React render. React state updates
 * only when coarse words or colours change; fine cents and Hz flow through
 * `reading.fine` straight to the meter DOM.
 */
export function useTunerReading(pitchStore: PitchStore, preset: Preset): TunerReading {
  const [coarse, setCoarse] = useState<TunerCoarse>(IDLE_COARSE);
  const [tracker] = useState(() => createTunerTracker(preset, setCoarse));
  const lastPitchRef = useRef<number>(-1);

  useEffect(() => {
    const presetChanged = tracker.setPreset(preset);
    const currentPitch = pitchStore.get();
    if (presetChanged || currentPitch !== lastPitchRef.current) {
      lastPitchRef.current = currentPitch;
      tracker.update(currentPitch);
    }
    return pitchStore.subscribe((nextPitch) => {
      lastPitchRef.current = nextPitch;
      tracker.update(nextPitch);
    });
  }, [pitchStore, preset, tracker]);

  return useMemo<TunerReading>(() => ({ ...coarse, fine: tracker.fineStore }), [coarse, tracker]);
}
