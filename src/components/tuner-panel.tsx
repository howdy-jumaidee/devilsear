import { useEffect, useRef } from "react";
import { freqToNote, noteToFreq, NOTE_NAMES } from "../lib/audio-engine";
import type { Preset } from "../lib/presets";
import { PresetSelector } from "./preset-selector";
import { StringDots } from "./string-dots";
import { VuMeter } from "./vu-meter";

/* ------------------------------ Tuner Panel ------------------------------ */

function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function TunerPanel({
  pitch,
  preset,
  onPresetChange,
}: {
  pitch: number;
  preset: Preset;
  onPresetChange: (id: string) => void;
}) {
  // Determine target note
  const detected = pitch > 0 ? freqToNote(pitch) : null;

  // Hysteresis: keep the previously locked target unless another string is
  // clearly closer (by > ~1.5 semitones margin), so a string being tuned far
  // from pitch doesn't flip mid-tune to a neighbor.
  const lockedTargetRef = useRef<number | null>(null);
  // Reset lock when preset changes.
  useEffect(() => {
    lockedTargetRef.current = null;
  }, [preset.id]);

  let targetMidi: number | null = null;
  if (detected) {
    if (preset.id === "chroma") {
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
      const locked = lockedTargetRef.current;
      const lockedStillValid = locked != null && preset.strings.some((s) => s.midi === locked);
      if (!lockedStillValid) {
        lockedTargetRef.current = nearest.midi;
        targetMidi = nearest.midi;
      } else {
        const lockedDist = Math.abs(detectedPos - locked!);
        // Switch only if the new candidate is clearly closer.
        if (lockedDist - nearestDist > 1.5) {
          lockedTargetRef.current = nearest.midi;
          targetMidi = nearest.midi;
        } else {
          targetMidi = locked!;
        }
      }
    }
  }

  let rawCents = 0;
  let displayName = "—";
  let displayOctave: number | string = "";
  if (detected && targetMidi != null) {
    const targetFreq = noteToFreq(targetMidi);
    rawCents = 1200 * Math.log2(pitch / targetFreq);
    const targetName = NOTE_NAMES[(targetMidi + 1200) % 12];
    const octave = Math.floor(targetMidi / 12) - 1;
    displayName = targetName;
    displayOctave = octave;
  } else if (detected) {
    displayName = detected.name;
    displayOctave = detected.octave;
  }

  // Light median-of-3 on cents to reject single-frame outliers. No EMA on
  // top — the needle spring already smooths visually, and stacked smoothing
  // was making the meter feel over-damped.
  const centsHistoryRef = useRef<number[]>([]);

  let cents: number | null = null;
  if (detected && targetMidi != null) {
    const h = centsHistoryRef.current;
    h.push(rawCents);
    if (h.length > 3) h.shift();
    const med = median(h);
    cents = Math.max(-50, Math.min(50, Math.round(med)));
  } else {
    // No active detection: clear history so the next note starts clean, and
    // let the meter rest at 0 (needle eases to center) instead of freezing
    // on the last reading.
    centsHistoryRef.current = [];
  }

  const inTune = detected && cents != null && Math.abs(cents) <= 5;

  return (
    <section aria-labelledby="tuner-heading" className="space-y-4">
      <h2 id="tuner-heading" className="sr-only">
        Tuner
      </h2>

      <PresetSelector value={preset.id} onChange={onPresetChange} />

      <VuMeter
        cents={cents}
        inTune={!!inTune}
        noteName={displayName}
        noteOctave={displayOctave}
        active={!!detected}
        hz={detected ? pitch : null}
      />

      {preset.id !== "chroma" && (
        <StringDots preset={preset} detectedMidi={detected?.midi ?? null} />
      )}
    </section>
  );
}
