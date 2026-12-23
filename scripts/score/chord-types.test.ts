import { describe, expect, test } from "bun:test";
import { CHORD_CONFIDENCE_THRESHOLD } from "../../src/components/chord-card";
import { analyzeChordSpectrum, bestChord, NOTE_NAMES } from "../../src/lib/audio-engine";
import { parseChord } from "../../src/lib/note-words";
import { createAnalyserFft } from "./fft";

// Simulated strings with overtones, through the same spectrum the browser
// makes. This proves the chord rules. It is not a score, real sound is harder.
const RATE = 48000;
const SIZE = 8192;
const analyser = createAnalyserFft(SIZE);
const OVERTONES = [1, 0.5, 0.3, 0.18, 0.12, 0.08];

function hear(midis: number[]) {
  const samples = new Float32Array(SIZE);
  midis.forEach((midi, n) => {
    const f = 440 * 2 ** ((midi - 69) / 12);
    OVERTONES.forEach((level, h) => {
      // A phase of its own for each partial, as on a real strum.
      const phase = n * 1.7 + h * 2.3;
      for (let i = 0; i < SIZE; i++) {
        samples[i] += 0.1 * level * Math.sin((2 * Math.PI * f * (h + 1) * i) / RATE + phase);
      }
    });
  });
  const { chroma, bass, singleNoteRatio } = analyzeChordSpectrum(
    analyser.computeFrequencyDb(samples),
    RATE,
    SIZE,
  );
  const best = bestChord(chroma, { bass, singleNoteRatio });
  return best && best.confidence >= CHORD_CONFIDENCE_THRESHOLD ? best.label : "not sure";
}

// Two voicings each, in semitones above a root between E2 and D#3. Sus2 has no
// close voicing: E2 and F#2 are 10 Hz apart, too near for this spectrum to
// split, and they share a string on a guitar.
const TYPES: Record<string, [number[], number[]]> = {
  "": [
    [0, 7, 12, 16, 19],
    [0, 4, 7, 12],
  ],
  min: [
    [0, 7, 12, 15, 19],
    [0, 3, 7, 12],
  ],
  "7": [
    [0, 7, 10, 16, 19],
    [0, 4, 7, 10],
  ],
  "5": [
    [0, 7],
    [0, 7, 12],
  ],
  sus2: [
    [0, 7, 12, 14, 19],
    [0, 7, 14, 19],
  ],
  sus4: [
    [0, 7, 12, 17, 19],
    [0, 5, 7, 12],
  ],
  "6": [
    [0, 7, 12, 16, 21],
    [0, 4, 7, 9],
  ],
  maj7: [
    [0, 7, 11, 16, 19],
    [0, 4, 7, 11],
  ],
  m7: [
    [0, 7, 10, 15, 19],
    [0, 3, 7, 10],
  ],
  dim: [
    [0, 6, 12, 15],
    [0, 3, 6, 12],
  ],
  aug: [
    [0, 8, 12, 16],
    [0, 4, 8, 12],
  ],
  add9: [
    [0, 7, 14, 16, 19],
    [0, 4, 7, 14],
  ],
};

describe("every chord type in every key, simulated", () => {
  for (const [type, voicings] of Object.entries(TYPES)) {
    test(type || "major", () => {
      const wrong: string[] = [];
      for (let root = 40; root < 52; root++) {
        const name = NOTE_NAMES[root % 12] + type;
        expect(parseChord(name)).not.toBeNull();
        for (const v of voicings) {
          const heard = hear(v.map((s) => root + s));
          if (heard !== name) wrong.push(`${name} [${v}]: ${heard}`);
        }
      }
      expect(wrong).toEqual([]);
    });
  }

  test("a single string is never a chord", () => {
    for (let midi = 40; midi <= 76; midi++) expect(hear([midi])).toBe("not sure");
  });

  test("the bass decides between chords with the same notes", () => {
    expect(hear([48, 55, 57, 64])).toBe("C6");
    expect(hear([45, 52, 55, 60, 64])).toBe("Am7");
    expect(hear([48, 50, 55, 60])).toBe("Csus2");
    expect(hear([43, 50, 55, 60])).toBe("Gsus4");
  });
});
