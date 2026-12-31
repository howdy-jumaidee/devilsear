import { describe, expect, test } from "bun:test";
import { NOTE_NAMES } from "./audio-engine";
import { CHORD_TYPES } from "./chord-weights";
import { chordOnScreen, noteWords, parseChord } from "./note-words";

describe("noteWords", () => {
  test("sharps get a real sharp sign, a spoken name and the flat as other name", () => {
    expect(noteWords("C#")).toEqual({
      display: "C♯",
      spoken: "C sharp",
      other: "also D flat",
    });
    expect(noteWords("D#")).toEqual({
      display: "D♯",
      spoken: "D sharp",
      other: "also E flat",
    });
    expect(noteWords("F#")).toEqual({
      display: "F♯",
      spoken: "F sharp",
      other: "also G flat",
    });
    expect(noteWords("G#")).toEqual({
      display: "G♯",
      spoken: "G sharp",
      other: "also A flat",
    });
    expect(noteWords("A#")).toEqual({
      display: "A♯",
      spoken: "A sharp",
      other: "also B flat",
    });
  });

  test("naturals have no other name", () => {
    for (const name of ["C", "D", "E", "F", "G", "A", "B"]) {
      expect(noteWords(name)).toEqual({ display: name, spoken: name, other: null });
    }
  });

  test("with flats, an engine sharp is named as its flat", () => {
    expect(noteWords("C#", true)).toEqual({
      display: "D♭",
      spoken: "D flat",
      other: "also C sharp",
    });
    expect(noteWords("D#", true)).toEqual({
      display: "E♭",
      spoken: "E flat",
      other: "also D sharp",
    });
    expect(noteWords("A#", true)).toEqual({
      display: "B♭",
      spoken: "B flat",
      other: "also A sharp",
    });
  });

  test("with flats, naturals do not change", () => {
    for (const name of ["C", "D", "E", "F", "G", "A", "B"]) {
      expect(noteWords(name, true)).toEqual({ display: name, spoken: name, other: null });
    }
  });

  test("anything the engine would not say returns null", () => {
    expect(noteWords("H")).toBeNull();
    expect(noteWords("Db")).toBeNull();
    expect(noteWords("C##")).toBeNull();
    expect(noteWords("c")).toBeNull();
    expect(noteWords("")).toBeNull();
  });
});

describe("parseChord", () => {
  test("major: root alone", () => {
    expect(parseChord("C")).toEqual({
      root: "C",
      type: "major",
      short: "C",
      spoken: "C major",
      tones: [
        { pitch: "C", interval: "Root" },
        { pitch: "E", interval: "Major third" },
        { pitch: "G", interval: "Fifth" },
      ],
    });
  });

  test("minor with a sharp root", () => {
    expect(parseChord("C#min")).toEqual({
      root: "C♯",
      type: "minor",
      short: "C♯m",
      spoken: "C sharp minor",
      tones: [
        { pitch: "C♯", interval: "Root" },
        { pitch: "E", interval: "Minor third" },
        { pitch: "G♯", interval: "Fifth" },
      ],
    });
  });

  test("dominant seventh", () => {
    expect(parseChord("A7")).toEqual({
      root: "A",
      type: "seventh",
      short: "A7",
      spoken: "A seventh",
      tones: [
        { pitch: "A", interval: "Root" },
        { pitch: "C♯", interval: "Major third" },
        { pitch: "E", interval: "Fifth" },
        { pitch: "G", interval: "Minor seventh" },
      ],
    });
  });

  test("every label the engine can produce parses", () => {
    for (const root of NOTE_NAMES) {
      for (const type of CHORD_TYPES) {
        expect(parseChord(root + (type === "maj" ? "" : type))).not.toBeNull();
      }
    }
  });

  test("unknown labels return null", () => {
    expect(parseChord("Cmin7")).toBeNull();
    expect(parseChord("C15")).toBeNull();
    expect(parseChord("C/G")).toBeNull();
    expect(parseChord("H")).toBeNull();
    expect(parseChord("B#")).toBeNull();
    expect(parseChord("cmin")).toBeNull();
    expect(parseChord("")).toBeNull();
  });
});

describe("chordOnScreen", () => {
  test("writes another bass note after a slash and says it", () => {
    expect(chordOnScreen({ label: "D", bass: "F#", also: [] })).toMatchObject({
      short: "D/F♯",
      spoken: "D major over F sharp",
      root: "D",
      bass: "F♯",
    });
  });

  test("lists the other names for the same notes", () => {
    const c6 = chordOnScreen({ label: "C6", bass: null, also: ["Am7"] });
    expect(c6).toMatchObject({ short: "C6", bass: null, also: ["Am7"] });
    expect(chordOnScreen({ label: "A#m6", bass: null, also: ["Gm7b5"] })?.also).toEqual(["Gm7♭5"]);
  });

  test("no chord is null", () => {
    expect(chordOnScreen({ label: "", bass: null, also: [] })).toBeNull();
  });
});
