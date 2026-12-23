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

export type ChordWords = {
  /** Root display name, e.g. "C♯". */
  root: string;
  type: "major" | "minor" | "seventh";
  /** Short name, e.g. "C", "C♯m", "A7". */
  short: string;
  /** Spoken name, e.g. "C major", "C sharp minor", "A seventh". */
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

// Semitones above the root and interval names, per chord type. Only the
// types the engine has: major, minor and dominant seventh.
const CHORD_TONES: Record<ChordWords["type"], [number, string][]> = {
  major: [
    [0, "Root"],
    [4, "Major third"],
    [7, "Fifth"],
  ],
  minor: [
    [0, "Root"],
    [3, "Minor third"],
    [7, "Fifth"],
  ],
  seventh: [
    [0, "Root"],
    [4, "Major third"],
    [7, "Fifth"],
    [10, "Minor seventh"],
  ],
};

/**
 * Parse an engine chord label: a root from NOTE_NAMES followed by nothing
 * (major), "min" (minor) or "7" (dominant seventh), e.g. "C", "C#min", "A7".
 * Returns null for anything else.
 */
export function parseChord(label: string): ChordWords | null {
  const match = /^([A-G]#?)(min|7)?$/.exec(label);
  if (!match) return null;
  const rootName = match[1];
  const rootPc = NOTE_NAMES.indexOf(rootName);
  if (rootPc === -1) return null;

  const root = noteWords(rootName);
  if (!root) return null;

  const suffix = match[2];
  const type: ChordWords["type"] =
    suffix === "min" ? "minor" : suffix === "7" ? "seventh" : "major";
  const short = root.display + (type === "minor" ? "m" : type === "seventh" ? "7" : "");
  const tones = CHORD_TONES[type].map(([semitones, interval]) => ({
    pitch: displayName(NOTE_NAMES[(rootPc + semitones) % 12]),
    interval,
  }));

  return { root: root.display, type, short, spoken: `${root.spoken} ${type}`, tones };
}
