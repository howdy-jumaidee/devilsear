import { NOTE_NAMES } from "./audio-engine";

/**
 * Words for the notes and chords the engine can name today. The engine names
 * notes with sharps (C#, D#, F#, G#, A#); the screen shows a real sharp sign,
 * says the name in words and gives the enharmonic flat as the other name.
 * Pure functions: no audio, no React.
 */

export type NoteWords = {
  /** Display name with a real sharp sign, e.g. "C♯". */
  display: string;
  /** Spoken name, e.g. "C sharp". */
  spoken: string;
  /** The enharmonic name as a sub line, e.g. "also D flat". Null for naturals. */
  other: string | null;
};

export type ChordTone = {
  /** Pitch name with a real sharp sign, e.g. "C♯". */
  pitch: string;
  /** Interval name, e.g. "Major third". */
  interval: string;
};

export type ChordType =
  | "major"
  | "minor"
  | "seventh"
  | "power"
  | "sus2"
  | "sus4"
  | "sixth"
  | "major7"
  | "minor7"
  | "diminished"
  | "augmented"
  | "add9"
  | "minor6"
  | "ninth"
  | "minor9"
  | "major9"
  | "half-diminished"
  | "diminished7"
  | "minor-major7"
  | "eleventh"
  | "thirteenth";

export type ChordWords = {
  /** Root display name, e.g. "C♯". */
  root: string;
  type: ChordType;
  /** Short name, e.g. "C", "C♯m", "A7", "Cmaj7". */
  short: string;
  /** Spoken name, e.g. "C major", "C sharp minor", "A seventh", "C major seventh". */
  spoken: string;
  tones: ChordTone[];
};

const SHARP_WORDS: Record<
  string,
  { display: string; spoken: string; flatDisplay: string; flatSpoken: string }
> = {
  "C#": { display: "C♯", spoken: "C sharp", flatDisplay: "D♭", flatSpoken: "D flat" },
  "D#": { display: "D♯", spoken: "D sharp", flatDisplay: "E♭", flatSpoken: "E flat" },
  "F#": { display: "F♯", spoken: "F sharp", flatDisplay: "G♭", flatSpoken: "G flat" },
  "G#": { display: "G♯", spoken: "G sharp", flatDisplay: "A♭", flatSpoken: "A flat" },
  "A#": { display: "A♯", spoken: "A sharp", flatDisplay: "B♭", flatSpoken: "B flat" },
};

/** Engine name to display name: the hash becomes a real sharp sign. */
function displayName(name: string): string {
  return name.replace("#", "♯");
}

/**
 * The display, spoken and other name of an engine note name. Naturals have
 * no other name. Returns null for anything the engine would not say.
 *
 * With flats, an engine sharp is named as its flat instead: the flat becomes
 * the main name on screen and in speech, and the sharp moves to the other
 * name. Tunings that are thought of in flats (Half step down) pass true.
 * Naturals do not change either way.
 */
export function noteWords(name: string, flats = false): NoteWords | null {
  const sharp = SHARP_WORDS[name];
  if (sharp) {
    if (flats) {
      return {
        display: sharp.flatDisplay,
        spoken: sharp.flatSpoken,
        other: `also ${sharp.spoken}`,
      };
    }
    return { display: sharp.display, spoken: sharp.spoken, other: `also ${sharp.flatSpoken}` };
  }
  if (NOTE_NAMES.includes(name)) {
    return { display: name, spoken: name, other: null };
  }
  return null;
}

type ChordSpec = {
  type: ChordType;
  shortSuffix: string;
  spokenSuffix: string;
  tones: [number, string][];
};

// Semitones above the root, display suffix, spoken suffix and interval names
// for every chord label the engine can emit.
const CHORD_SPECS: Record<string, ChordSpec> = {
  "": {
    type: "major",
    shortSuffix: "",
    spokenSuffix: "major",
    tones: [
      [0, "Root"],
      [4, "Major third"],
      [7, "Fifth"],
    ],
  },
  min: {
    type: "minor",
    shortSuffix: "m",
    spokenSuffix: "minor",
    tones: [
      [0, "Root"],
      [3, "Minor third"],
      [7, "Fifth"],
    ],
  },
  "7": {
    type: "seventh",
    shortSuffix: "7",
    spokenSuffix: "seventh",
    tones: [
      [0, "Root"],
      [4, "Major third"],
      [7, "Fifth"],
      [10, "Minor seventh"],
    ],
  },
  "5": {
    type: "power",
    shortSuffix: "5",
    spokenSuffix: "power chord",
    tones: [
      [0, "Root"],
      [7, "Fifth"],
    ],
  },
  sus2: {
    type: "sus2",
    shortSuffix: "sus2",
    spokenSuffix: "sus two",
    tones: [
      [0, "Root"],
      [2, "Second"],
      [7, "Fifth"],
    ],
  },
  sus4: {
    type: "sus4",
    shortSuffix: "sus4",
    spokenSuffix: "sus four",
    tones: [
      [0, "Root"],
      [5, "Fourth"],
      [7, "Fifth"],
    ],
  },
  "6": {
    type: "sixth",
    shortSuffix: "6",
    spokenSuffix: "sixth",
    tones: [
      [0, "Root"],
      [4, "Major third"],
      [7, "Fifth"],
      [9, "Sixth"],
    ],
  },
  maj7: {
    type: "major7",
    shortSuffix: "maj7",
    spokenSuffix: "major seventh",
    tones: [
      [0, "Root"],
      [4, "Major third"],
      [7, "Fifth"],
      [11, "Major seventh"],
    ],
  },
  m7: {
    type: "minor7",
    shortSuffix: "m7",
    spokenSuffix: "minor seventh",
    tones: [
      [0, "Root"],
      [3, "Minor third"],
      [7, "Fifth"],
      [10, "Minor seventh"],
    ],
  },
  dim: {
    type: "diminished",
    shortSuffix: "dim",
    spokenSuffix: "diminished",
    tones: [
      [0, "Root"],
      [3, "Minor third"],
      [6, "Diminished fifth"],
    ],
  },
  aug: {
    type: "augmented",
    shortSuffix: "aug",
    spokenSuffix: "augmented",
    tones: [
      [0, "Root"],
      [4, "Major third"],
      [8, "Augmented fifth"],
    ],
  },
  add9: {
    type: "add9",
    shortSuffix: "add9",
    spokenSuffix: "add nine",
    tones: [
      [0, "Root"],
      [4, "Major third"],
      [7, "Fifth"],
      [2, "Ninth"],
    ],
  },
  m6: {
    type: "minor6",
    shortSuffix: "m6",
    spokenSuffix: "minor sixth",
    tones: [
      [0, "Root"],
      [3, "Minor third"],
      [7, "Fifth"],
      [9, "Sixth"],
    ],
  },
  "9": {
    type: "ninth",
    shortSuffix: "9",
    spokenSuffix: "ninth",
    tones: [
      [0, "Root"],
      [4, "Major third"],
      [7, "Fifth"],
      [10, "Minor seventh"],
      [2, "Ninth"],
    ],
  },
  m9: {
    type: "minor9",
    shortSuffix: "m9",
    spokenSuffix: "minor ninth",
    tones: [
      [0, "Root"],
      [3, "Minor third"],
      [7, "Fifth"],
      [10, "Minor seventh"],
      [2, "Ninth"],
    ],
  },
  maj9: {
    type: "major9",
    shortSuffix: "maj9",
    spokenSuffix: "major ninth",
    tones: [
      [0, "Root"],
      [4, "Major third"],
      [7, "Fifth"],
      [11, "Major seventh"],
      [2, "Ninth"],
    ],
  },
  m7b5: {
    type: "half-diminished",
    shortSuffix: "m7♭5",
    spokenSuffix: "minor seventh flat five",
    tones: [
      [0, "Root"],
      [3, "Minor third"],
      [6, "Diminished fifth"],
      [10, "Minor seventh"],
    ],
  },
  dim7: {
    type: "diminished7",
    shortSuffix: "dim7",
    spokenSuffix: "diminished seventh",
    tones: [
      [0, "Root"],
      [3, "Minor third"],
      [6, "Diminished fifth"],
      [9, "Diminished seventh"],
    ],
  },
  mMaj7: {
    type: "minor-major7",
    shortSuffix: "m(maj7)",
    spokenSuffix: "minor major seventh",
    tones: [
      [0, "Root"],
      [3, "Minor third"],
      [7, "Fifth"],
      [11, "Major seventh"],
    ],
  },
  "11": {
    type: "eleventh",
    shortSuffix: "11",
    spokenSuffix: "eleventh",
    tones: [
      [0, "Root"],
      [7, "Fifth"],
      [10, "Minor seventh"],
      [2, "Ninth"],
      [5, "Eleventh"],
    ],
  },
  "13": {
    type: "thirteenth",
    shortSuffix: "13",
    spokenSuffix: "thirteenth",
    tones: [
      [0, "Root"],
      [4, "Major third"],
      [7, "Fifth"],
      [10, "Minor seventh"],
      [2, "Ninth"],
      [9, "Thirteenth"],
    ],
  },
};

/**
 * Parse an engine chord label: a root from NOTE_NAMES followed by nothing
 * (major) or one of the suffixes in CHORD_SPECS. Returns null for anything else.
 */
export function parseChord(label: string): ChordWords | null {
  const match =
    /^([A-G]#?)(min|maj7|maj9|mMaj7|m7b5|m7|m6|m9|sus2|sus4|add9|dim7|dim|aug|11|13|9|7|5|6)?$/.exec(
      label,
    );
  if (!match) return null;
  const rootName = match[1];
  const rootPc = NOTE_NAMES.indexOf(rootName);
  if (rootPc === -1) return null;

  const root = noteWords(rootName);
  if (!root) return null;

  const spec = CHORD_SPECS[match[2] ?? ""];
  if (!spec) return null;

  const short = root.display + spec.shortSuffix;
  const tones = spec.tones.map(([semitones, interval]) => ({
    pitch: displayName(NOTE_NAMES[(rootPc + semitones) % 12]),
    interval,
  }));

  return {
    root: root.display,
    type: spec.type,
    short,
    spoken: `${root.spoken} ${spec.spokenSuffix}`,
    tones,
  };
}

export type ChordOnScreen = ChordWords & {
  /** The bass note after the slash, e.g. "G" in C/G. Null when the root is lowest. */
  bass: string | null;
  /** Other names for exactly the same notes, e.g. ["Am7"] for C6. */
  also: string[];
};

/**
 * Everything the screen says about a chord the engine heard: C/G when another
 * note than the root is lowest, and the other names for the same notes.
 */
export function chordOnScreen(chord: {
  label: string;
  bass: string | null;
  also: string[];
}): ChordOnScreen | null {
  const parsed = parseChord(chord.label);
  if (!parsed) return null;
  const bass = chord.bass ? noteWords(chord.bass) : null;
  return {
    ...parsed,
    short: bass ? `${parsed.short}/${bass.display}` : parsed.short,
    spoken: bass ? `${parsed.spoken} over ${bass.spoken}` : parsed.spoken,
    bass: bass ? bass.display : null,
    also: chord.also.flatMap((label) => parseChord(label)?.short ?? []),
  };
}
