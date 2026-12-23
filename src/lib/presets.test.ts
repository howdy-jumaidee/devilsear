import { describe, expect, test } from "bun:test";
import { PRESETS } from "./presets";

// Pitch class of a string label like "E", "e", "E♭" or "F♯": the letter
// gives the natural note, each flat sign lowers it a semitone and each sharp
// sign raises it. Lowercase only marks the octave, not the pitch class.
const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function labelPitchClass(label: string): number {
  let pc = LETTER_PC[label[0].toUpperCase()];
  for (const ch of label.slice(1)) {
    if (ch === "♭") pc -= 1;
    else if (ch === "♯") pc += 1;
  }
  return ((pc % 12) + 12) % 12;
}

describe("PRESETS", () => {
  test("the menu order is the approved one", () => {
    expect(PRESETS.map((p) => p.id)).toEqual([
      "standard",
      "halfdown",
      "dropd",
      "dropc",
      "dadgad",
      "opend",
      "openg",
      "chroma",
    ]);
  });

  test("ids are unique", () => {
    const ids = PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("every preset but Chromatic has six strings with rising midi", () => {
    for (const p of PRESETS) {
      if (p.id === "chroma") {
        expect(p.strings).toHaveLength(0);
        continue;
      }
      expect(p.strings).toHaveLength(6);
      for (let i = 1; i < p.strings.length; i++) {
        expect(p.strings[i].midi).toBeGreaterThan(p.strings[i - 1].midi);
      }
    }
  });

  test("each label matches its midi note name", () => {
    for (const p of PRESETS) {
      for (const s of p.strings) {
        expect(labelPitchClass(s.label)).toBe(((s.midi % 12) + 12) % 12);
      }
    }
  });

  test("the new presets have the approved strings, low string first", () => {
    const midi = (id: string) => PRESETS.find((p) => p.id === id)!.strings.map((s) => s.midi);
    expect(midi("halfdown")).toEqual([39, 44, 49, 54, 58, 63]);
    expect(midi("dropc")).toEqual([36, 43, 48, 53, 57, 62]);
    expect(midi("dadgad")).toEqual([38, 45, 50, 55, 57, 62]);
    expect(midi("opend")).toEqual([38, 45, 50, 54, 57, 62]);
  });

  test("only Half step down is named in flats", () => {
    for (const p of PRESETS) {
      expect(p.flats === true).toBe(p.id === "halfdown");
    }
  });
});
