import { describe, expect, test } from "bun:test";
import {
  CHORD_TYPES,
  isChordTypeKnownByEngine,
  parseChordName,
  parseFilename,
  parseNoteName,
} from "./filename";

describe("parseFilename: notes", () => {
  test("parses five part note names with sharps and flats", () => {
    const cases: [string, number, string, string, string, string][] = [
      ["note_E2_guitar_phone_01.m4a", 40, "E2", "guitar", "phone", "01"],
      ["note_F#3_guitar_laptop_02.wav", 54, "F#3", "guitar", "laptop", "02"],
      ["note_Fs3_guitar_phone_01.aiff", 54, "F#3", "guitar", "phone", "01"],
      ["note_F♯3_piano_phone_03.flac", 54, "F#3", "piano", "phone", "03"],
      ["note_Bb2_guitar_phone_01.mp3", 46, "A#2", "guitar", "phone", "01"],
      ["note_B♭2_piano_laptop_01.ogg", 46, "A#2", "piano", "laptop", "01"],
      ["note_A4_piano_phone_01.wav", 69, "A4", "piano", "phone", "01"],
    ];

    for (const [file, midi, label, instrument, device, take] of cases) {
      const res = parseFilename(file);
      expect(res.ok).toBe(true);
      if (!res.ok || res.value.kind !== "note") continue;
      expect(res.value.midi).toBe(midi);
      expect(res.value.label).toBe(label);
      expect(res.value.instrument).toBe(instrument);
      expect(res.value.device).toBe(device);
      expect(res.value.take).toBe(take);
    }
  });

  test("treats enharmonic notes as equal keys", () => {
    const cSharp = parseNoteName("C#4");
    const cS = parseNoteName("Cs4");
    const dFlat = parseNoteName("Db4");
    expect(cSharp).not.toBeNull();
    expect(cS?.key).toBe(cSharp?.key);
    expect(dFlat?.key).toBe(cSharp?.key);
    expect(dFlat?.midi).toBe(61);
  });

  test("accepts older four part names without an instrument", () => {
    const res = parseFilename("note_E2_phone_01.wav");
    expect(res.ok).toBe(true);
    if (!res.ok || res.value.kind !== "note") return;
    expect(res.value.midi).toBe(40);
    expect(res.value.instrument).toBe("unknown");
    expect(res.value.device).toBe("phone");
    expect(res.value.take).toBe("01");
  });
});

describe("parseFilename: chords", () => {
  test("distinguishes Fsus4 from Fssus4 and Fsus2 from Fssus2", () => {
    const fSus4 = parseChordName("Fsus4");
    expect(fSus4?.rootPc).toBe(5);
    expect(fSus4?.chordType).toBe("sus4");

    const fsSus4 = parseChordName("Fssus4");
    expect(fsSus4?.rootPc).toBe(6);
    expect(fsSus4?.chordType).toBe("sus4");

    const fSus2 = parseChordName("Fsus2");
    expect(fSus2?.rootPc).toBe(5);
    expect(fSus2?.chordType).toBe("sus2");

    const fsSus2 = parseChordName("Fssus2");
    expect(fsSus2?.rootPc).toBe(6);
    expect(fsSus2?.chordType).toBe("sus2");

    const fSharp = parseChordName("Fs");
    expect(fSharp?.rootPc).toBe(6);
    expect(fSharp?.chordType).toBe("maj");
  });

  test("parses all supported chord types and aliases", () => {
    const examples: [string, string][] = [
      ["C", "maj"],
      ["Cmaj", "maj"],
      ["Am", "min"],
      ["Amin", "min"],
      ["E7", "7"],
      ["E5", "5"],
      ["Dsus2", "sus2"],
      ["Csus4", "sus4"],
      ["G6", "6"],
      ["Am6", "m6"],
      ["Cmaj7", "maj7"],
      ["Am7", "m7"],
      ["Bdim", "dim"],
      ["Caug", "aug"],
      ["Cadd9", "add9"],
      ["G9", "9"],
      ["Bm7b5", "m7b5"],
      ["Bdim7", "dim7"],
      ["CmMaj7", "mMaj7"],
      ["G11", "11"],
      ["G13", "13"],
    ];

    const seen = new Set<string>();
    for (const [name, expectedType] of examples) {
      const parsed = parseChordName(name);
      expect(parsed).not.toBeNull();
      expect(parsed?.chordType).toBe(expectedType);
      seen.add(expectedType);
    }
    for (const t of CHORD_TYPES) expect(seen.has(t)).toBe(true);
  });

  test("parses bass notes with a dash and ignores bass in the scoring key", () => {
    const cg = parseFilename("chord_C-G_piano_phone_01.m4a");
    expect(cg.ok).toBe(true);
    if (!cg.ok || cg.value.kind !== "chord") return;
    expect(cg.value.rootPc).toBe(0);
    expect(cg.value.chordType).toBe("maj");
    expect(cg.value.bassPc).toBe(7);
    expect(cg.value.bassName).toBe("G");
    expect(cg.value.label).toBe("C/G");
    expect(cg.value.key).toBe("chord:0:maj");

    const dFs = parseFilename("chord_D-Fs_guitar_phone_01.m4a");
    expect(dFs.ok).toBe(true);
    if (!dFs.ok || dFs.value.kind !== "chord") return;
    expect(dFs.value.rootPc).toBe(2);
    expect(dFs.value.bassPc).toBe(6);
    expect(dFs.value.bassName).toBe("F#");
    expect(dFs.value.label).toBe("D/F#");
  });

  test("treats enharmonic chords and major/minor aliases as equal", () => {
    expect(parseChordName("C#m")?.key).toBe(parseChordName("Dbmin")?.key);
    expect(parseChordName("Bb7")?.key).toBe(parseChordName("A#7")?.key);
    expect(parseChordName("B♭maj")?.key).toBe(parseChordName("As")?.key);
  });

  test("detects chord types the current engine knows", () => {
    expect(isChordTypeKnownByEngine("maj")).toBe(true);
    expect(isChordTypeKnownByEngine("min")).toBe(true);
    expect(isChordTypeKnownByEngine("7")).toBe(true);
    expect(isChordTypeKnownByEngine("m7")).toBe(true);
    expect(isChordTypeKnownByEngine("sus4")).toBe(true);
    expect(isChordTypeKnownByEngine("9")).toBe(false);
    expect(isChordTypeKnownByEngine("m7b5")).toBe(false);
  });
});

describe("parseFilename: none and invalid names", () => {
  test("parses none recordings with free words", () => {
    const res = parseFilename("none_talking_room_phone_01.m4a");
    expect(res.ok).toBe(true);
    if (!res.ok || res.value.kind !== "none") return;
    expect(res.value.label).toBe("talking");
    expect(res.value.key).toBeNull();
    expect(res.value.instrument).toBe("room");
    expect(res.value.device).toBe("phone");
  });

  test("rejects malformed names with a clear reason", () => {
    const bad = [
      "random.wav",
      "note_E2_phone.wav",
      "note_E2_guitar_phone.wav",
      "note_E_guitar_phone_01.wav",
      "note_H2_guitar_phone_01.wav",
      "chord_Cweird_guitar_phone_01.m4a",
      "chord_C-Z_guitar_phone_01.m4a",
      "chord_C-G-E_guitar_phone_01.m4a",
      "other_A4_guitar_phone_01.wav",
      "note__guitar_phone_01.wav",
      "note_E2_guitar_phone_01_extra.wav",
    ];
    for (const file of bad) {
      const res = parseFilename(file);
      expect(res.ok).toBe(false);
    }
  });
});
