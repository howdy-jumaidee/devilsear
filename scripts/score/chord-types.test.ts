import { describe, expect, test } from "bun:test";
import { CHORD_CONFIDENCE_THRESHOLD } from "../../src/components/chord-card";
import { NOTE_NAMES } from "../../src/lib/audio-engine";
import { CHORD_FEATURE_COUNT, chordFeatures } from "../../src/lib/chord-features";
import { CHORD_SCORE_COUNT, readChord, scoreChords } from "../../src/lib/chord-model";
import { CHORD_TYPES } from "../../src/lib/chord-weights";
import { parseChord } from "../../src/lib/note-words";
import { ringing, type SimulatedString } from "./simulate";

function hear(strings: SimulatedString[]) {
  const source = ringing(strings);
  const features = new Float32Array(CHORD_FEATURE_COUNT);
  const scores = new Float32Array(CHORD_SCORE_COUNT);
  const spectrum = source.getFrequencyData();
  if (!spectrum) throw new Error("no spectrum");
  chordFeatures(spectrum, source.sampleRate, source.fftSize, features);
  scoreChords(features, scores);
  const guess = readChord(scores);
  return guess && guess.confidence >= CHORD_CONFIDENCE_THRESHOLD ? guess : null;
}

// One open voicing each, in semitones above a root between E2 and D#3.
const VOICINGS: Record<(typeof CHORD_TYPES)[number], number[]> = {
  maj: [0, 7, 12, 16, 19],
  min: [0, 7, 12, 15, 19],
  "7": [0, 7, 10, 16, 19],
  "5": [0, 7, 12],
  sus2: [0, 7, 12, 14, 19],
  sus4: [0, 7, 12, 17, 19],
  "6": [0, 7, 12, 16, 21],
  m6: [0, 7, 12, 15, 21],
  maj7: [0, 7, 11, 16, 19],
  m7: [0, 7, 10, 15, 19],
  dim: [0, 6, 12, 15],
  aug: [0, 8, 12, 16],
  add9: [0, 7, 14, 16, 19],
  "9": [0, 7, 10, 14, 16],
  m9: [0, 7, 10, 14, 15],
  maj9: [0, 7, 11, 14, 16],
  m7b5: [0, 6, 10, 15],
  dim7: [0, 6, 9, 15],
  mMaj7: [0, 7, 11, 15, 19],
  "11": [0, 7, 10, 14, 17],
  "13": [0, 4, 10, 14, 19, 21],
};

describe("every chord type in every key, simulated", () => {
  for (const type of CHORD_TYPES) {
    // The model learned from recordings, not from these clean tones, so a few
    // of the lowest roots may stay unsure. Nine of twelve keys have to be right.
    // Power chords are the known weak spot: four is enough, but a wrong name
    // is not.
    test(type, () => {
      const missed: string[] = [];
      let wrong = 0;
      for (let root = 40; root < 52; root++) {
        const name = NOTE_NAMES[root % 12] + (type === "maj" ? "" : type);
        expect(parseChord(name)).not.toBeNull();
        const heard = hear(VOICINGS[type].map((step) => root + step));
        if (heard?.label !== name && !heard?.also.includes(name)) {
          missed.push(`${name}: ${heard?.label ?? "not sure"}`);
          if (heard) wrong++;
        }
      }
      expect(missed.length, missed.join(", ")).toBeLessThanOrEqual(type === "5" ? 8 : 3);
      if (type === "5") expect(wrong, missed.join(", ")).toBe(0);
    });
  }

  test("a single string is never a chord", () => {
    for (let midi = 40; midi <= 84; midi++) expect(hear([midi])).toBeNull();
  });
});

describe("the bass note and names for the same notes", () => {
  test("the bass decides between chords with the same notes, and both names show", () => {
    expect(hear([48, 55, 57, 64])).toMatchObject({ label: "C6", also: ["Am7"], bass: null });
    expect(hear([45, 52, 55, 60, 64])).toMatchObject({ label: "Am7", also: ["C6"], bass: null });
    expect(hear([48, 50, 55, 60])).toMatchObject({ label: "Csus2", also: ["Gsus4"] });
    expect(hear([43, 50, 55, 60])).toMatchObject({ label: "Gsus4", also: ["Csus2"] });
  });

  test("another note than the root in the bass is named", () => {
    expect(hear([48, 52, 55, 60])).toMatchObject({ label: "C", bass: null });
    expect(hear([43, 48, 52, 55, 60])).toMatchObject({ label: "C", bass: "G" });
    expect(hear([40, 48, 55, 60])).toMatchObject({ label: "C", bass: "E" });
    expect(hear([42, 50, 57, 62])).toMatchObject({ label: "D", bass: "F#" });
  });
});
