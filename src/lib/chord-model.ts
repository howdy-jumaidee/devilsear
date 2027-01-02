import { CHORD_FEATURE_COUNT, FEATURES_PER_PITCH_CLASS } from "./chord-features";
import { NOTE_NAMES } from "./audio-engine";
import { b1, b2, CHORD_TYPES, HIDDEN, W1, W2 } from "./chord-weights";

/**
 * A small neural net that names chords. It looks at the sound from each of the
 * twelve possible roots in turn and says how much it sounds like each chord
 * type on that root, how much like no chord at all, and which note is the bass.
 * Trained by scripts/chord-model on real guitar and piano. It runs here, in the
 * browser. No sound leaves the device.
 */

export type ChordTypeName = (typeof CHORD_TYPES)[number];

/** Semitones above the root for every type. */
const STEPS: Record<ChordTypeName, number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  "7": [0, 4, 7, 10],
  "5": [0, 7],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  "6": [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  add9: [0, 2, 4, 7],
  "9": [0, 2, 4, 7, 10],
  m9: [0, 2, 3, 7, 10],
  maj9: [0, 2, 4, 7, 11],
  m7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9],
  mMaj7: [0, 3, 7, 11],
  "11": [0, 2, 5, 7, 10],
  "13": [0, 2, 4, 7, 9, 10],
};

const TYPES = CHORD_TYPES.length;
const OUTPUTS = TYPES + 2;
const CHORDS = 12 * TYPES;
/** Chords, then "no chord", then the twelve bass notes. */
export const CHORD_SCORE_COUNT = CHORDS + 1 + 12;

function unpack({ scale, bytes }: { scale: number; bytes: string }): Float32Array {
  const raw = atob(bytes);
  const out = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = ((raw.charCodeAt(i) << 24) >> 24) * scale;
  return out;
}

const w1 = unpack(W1);
const w2 = unpack(W2);
const bias1 = unpack(b1);
const bias2 = unpack(b2);
const hidden = new Float32Array(HIDDEN);

/** Raw scores for one moment of sound. Not yet chances: see readChord. */
export function scoreChords(features: Float32Array, out: Float32Array): void {
  out[CHORDS] = 0;
  for (let root = 0; root < 12; root++) {
    hidden.set(bias1);
    for (let i = 0; i < CHORD_FEATURE_COUNT; i++) {
      const x = features[(i + root * FEATURES_PER_PITCH_CLASS) % CHORD_FEATURE_COUNT];
      if (x === 0) continue;
      const row = i * HIDDEN;
      for (let h = 0; h < HIDDEN; h++) hidden[h] += x * w1[row + h];
    }
    for (let t = 0; t < OUTPUTS; t++) {
      let sum = bias2[t];
      for (let h = 0; h < HIDDEN; h++) if (hidden[h] > 0) sum += hidden[h] * w2[h * OUTPUTS + t];
      if (t < TYPES) out[root * TYPES + t] = sum;
      else if (t === TYPES) out[CHORDS] += sum / 3;
      else out[CHORDS + 1 + root] = sum;
    }
  }
}

// Every chord as a set of pitch classes, and who shares that set: C6 and Am7
// are the same four notes.
const labels: string[] = [];
const noteSets: number[] = [];
for (let root = 0; root < 12; root++) {
  for (const type of CHORD_TYPES) {
    labels.push(NOTE_NAMES[root] + (type === "maj" ? "" : type));
    noteSets.push(STEPS[type].reduce((set, step) => set | (1 << ((root + step) % 12)), 0));
  }
}
const twins = noteSets.map((set) => noteSets.flatMap((other, i) => (other === set ? [i] : [])));

/** How sure the bass has to be before it is written after the slash. */
const BASS_SURE = 0.65;

export type ChordGuess = {
  label: string;
  /** The chance that these are the notes, 0 to 1. Names of the same notes add up. */
  confidence: number;
  /** The bass note when it is another chord tone than the root. */
  bass: string | null;
  /** Other names for exactly the same notes, the most likely first. */
  also: string[];
};

const chances = new Float32Array(CHORD_SCORE_COUNT);

function toChances(scores: Float32Array, from: number, to: number): void {
  let max = -Infinity;
  for (let i = from; i < to; i++) max = Math.max(max, scores[i]);
  let sum = 0;
  for (let i = from; i < to; i++) sum += chances[i] = Math.exp(scores[i] - max);
  for (let i = from; i < to; i++) chances[i] /= sum;
}

/** The best name for the scores, or null when it sounds like no chord. */
export function readChord(scores: Float32Array): ChordGuess | null {
  toChances(scores, 0, CHORDS + 1);
  toChances(scores, CHORDS + 1, CHORD_SCORE_COUNT);
  const together = (i: number) => twins[i].reduce((sum, twin) => sum + chances[twin], 0);

  let best = 0;
  let confidence = 0;
  for (let i = 0; i < CHORDS; i++) {
    const c = together(i);
    if (c > confidence + 1e-6 || (c > confidence - 1e-6 && chances[i] > chances[best])) {
      best = i;
      confidence = c;
    }
  }
  if (chances[CHORDS] > confidence) return null;

  const root = Math.floor(best / TYPES);
  let bass = 0;
  for (let pc = 1; pc < 12; pc++) {
    if (chances[CHORDS + 1 + pc] > chances[CHORDS + 1 + bass]) bass = pc;
  }
  const slash =
    bass !== root && (noteSets[best] >> bass) & 1 && chances[CHORDS + 1 + bass] >= BASS_SURE;
  return {
    label: labels[best],
    confidence: Math.min(1, confidence),
    bass: slash ? NOTE_NAMES[bass] : null,
    also: twins[best]
      .filter((i) => i !== best)
      .sort((a, b) => chances[b] - chances[a])
      .map((i) => labels[i]),
  };
}
