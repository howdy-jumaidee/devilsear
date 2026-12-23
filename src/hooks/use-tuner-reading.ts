import { useMemo, useRef } from "react";
import { freqToNote, noteToFreq, NOTE_NAMES } from "../lib/audio-engine";
import type { Preset } from "../lib/presets";

export type TunerReading = {
  state: "idle" | "off" | "in";
  name: string | null;
  octave: number | null;
  cents: number | null;
  hz: number | null;
  targetMidi: number | null;
};

const IDLE: TunerReading = {
  state: "idle",
  name: null,
  octave: null,
  cents: null,
  hz: null,
  targetMidi: null,
};

function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * The tuner reading: target lock, median of three and cents maths, moved out
 * of the old tuner panel. The maths is unchanged.
 *
 * The lock and the cents history live in refs and are only updated when the
 * pitch actually changed since the last computation, so a second render for
 * the same pitch (StrictMode, a parent re-render) never pushes a sample
 * twice. The cached reading is returned for an unchanged pitch.
 */
export function useTunerReading(pitch: number, preset: Preset): TunerReading {
  const lockRef = useRef<number | null>(null);
  const historyRef = useRef<number[]>([]);
  const lastRef = useRef<{ pitch: number; presetId: string; reading: TunerReading } | null>(null);

  return useMemo(() => {
    const last = lastRef.current;
    if (last && last.pitch === pitch && last.presetId === preset.id) {
      return last.reading;
    }
    if (last && last.presetId !== preset.id) {
      // Preset changed: drop the lock and the history so the nearest string
      // of the new preset wins and the next note starts clean.
      lockRef.current = null;
      historyRef.current = [];
    }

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
        const locked = lockRef.current;
        const lockedStillValid = locked != null && preset.strings.some((s) => s.midi === locked);
        if (!lockedStillValid) {
          lockRef.current = nearest.midi;
          targetMidi = nearest.midi;
        } else {
          const lockedDist = Math.abs(detectedPos - locked);
          // Switch only if the new candidate is clearly closer.
          if (lockedDist - nearestDist > 1.5) {
            lockRef.current = nearest.midi;
            targetMidi = nearest.midi;
          } else {
            targetMidi = locked;
          }
        }
      }
    }

    let reading: TunerReading;
    if (!detected) {
      // No active detection: clear history so the next note starts clean.
      historyRef.current = [];
      reading = IDLE;
    } else {
      const name = targetMidi != null ? NOTE_NAMES[(targetMidi + 1200) % 12] : detected.name;
      const octave = targetMidi != null ? Math.floor(targetMidi / 12) - 1 : detected.octave;

      // Light median-of-3 on cents to reject single-frame outliers.
      let cents: number | null = null;
      if (targetMidi != null) {
        const rawCents = 1200 * Math.log2(pitch / noteToFreq(targetMidi));
        const h = historyRef.current;
        h.push(rawCents);
        if (h.length > 3) h.shift();
        cents = Math.max(-50, Math.min(50, Math.round(median(h))));
      }

      const inTune = cents != null && Math.abs(cents) <= 5;
      reading = {
        state: cents == null ? "idle" : inTune ? "in" : "off",
        name,
        octave,
        cents,
        hz: pitch,
        targetMidi,
      };
    }

    lastRef.current = { pitch, presetId: preset.id, reading };
    return reading;
  }, [pitch, preset]);
}
