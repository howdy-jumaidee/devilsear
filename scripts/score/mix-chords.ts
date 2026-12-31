// Builds chords out of real single notes, for the chord types nobody has
// recorded for us: sus, dim, aug, 9, 11, 13 and every chord on the piano.
// The strings and hammers are real. What is missing is how strings affect each
// other in one instrument, so real recordings count for more.
//
//   bun scripts/score/mix-chords.ts <sound folder> <per type>
//
// Reads work-note, check-note and piano-loud or piano-note in that folder, and
// writes work-mix-guitar, check-mix-guitar, work-mix-piano and check-mix-piano.
// Guitar notes for work and check come from different players. The piano is one
// instrument, so work and check use different roots.

import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decodeAudioFile } from "./decode";
import { parseNoteName } from "./filename";

const RATE = 48_000;
const NAMES = ["C", "Cs", "D", "Ds", "E", "F", "Fs", "G", "Gs", "A", "As", "B"];

// Semitones above the root, lowest first, the way each chord is mostly played.
const TYPES: Record<string, number[][]> = {
  "": [[0, 4, 7]],
  m: [[0, 3, 7]],
  "5": [[0, 7]],
  sus2: [[0, 2, 7]],
  sus4: [[0, 5, 7]],
  dim: [[0, 3, 6]],
  aug: [[0, 4, 8]],
  "6": [[0, 4, 7, 9]],
  m6: [[0, 3, 7, 9]],
  "7": [
    [0, 4, 7, 10],
    [0, 4, 10],
  ],
  maj7: [
    [0, 4, 7, 11],
    [0, 4, 11],
  ],
  m7: [
    [0, 3, 7, 10],
    [0, 3, 10],
  ],
  mMaj7: [[0, 3, 7, 11]],
  m7b5: [[0, 3, 6, 10]],
  dim7: [[0, 3, 6, 9]],
  add9: [
    [0, 4, 7, 14],
    [0, 2, 4, 7],
  ],
  "9": [
    [0, 4, 7, 10, 14],
    [0, 4, 10, 14],
  ],
  m9: [
    [0, 3, 7, 10, 14],
    [0, 3, 10, 14],
  ],
  maj9: [
    [0, 4, 7, 11, 14],
    [0, 4, 11, 14],
  ],
  "11": [
    [0, 7, 10, 14, 17],
    [0, 4, 7, 10, 14, 17],
  ],
  "13": [
    [0, 4, 10, 14, 21],
    [0, 4, 7, 10, 21],
  ],
};

// Types where another bass note keeps the name. A sixth or a sus chord on
// another bass is a different chord with the same notes, so those stay put.
const INVERTIBLE = new Set(["", "m", "7", "maj7"]);

// Guitar shapes from low E up, x for a string not played. They are moved up
// the neck to reach other roots. checkShapes makes sure each one is its type.
const SHAPES: Record<string, [root: string, frets: string][]> = {
  "": [
    ["C", "x32010"],
    ["C", "332010"],
    ["G", "320003"],
    ["E", "022100"],
    ["D", "xx0232"],
    ["D", "200232"],
    ["A", "x02220"],
    ["F", "133211"],
  ],
  m: [
    ["E", "022000"],
    ["D", "xx0231"],
    ["A", "x02210"],
    ["A", "002210"],
    ["F", "133111"],
    ["C", "x35543"],
  ],
  "5": [
    ["E", "022xxx"],
    ["A", "x022xx"],
    ["A", "x0225x"],
    ["D", "xx023x"],
    ["G", "355xxx"],
  ],
  sus2: [
    ["A", "x02200"],
    ["D", "xx0230"],
    ["C", "x35533"],
  ],
  sus4: [
    ["E", "022200"],
    ["A", "x02230"],
    ["D", "xx0233"],
    ["C", "x33011"],
  ],
  dim: [
    ["A", "x0121x"],
    ["D", "xx0131"],
    ["E", "0120xx"],
  ],
  aug: [
    ["C", "x32110"],
    ["D", "xx0332"],
    ["A", "x03221"],
  ],
  "6": [
    ["E", "022120"],
    ["A", "x02222"],
    ["D", "xx0202"],
    ["G", "320000"],
  ],
  m6: [
    ["E", "022020"],
    ["D", "xx0201"],
    ["A", "x02212"],
  ],
  "7": [
    ["E", "020100"],
    ["A", "x02020"],
    ["D", "xx0212"],
    ["C", "x32310"],
    ["G", "320001"],
    ["F", "131211"],
  ],
  maj7: [
    ["E", "021100"],
    ["A", "x02120"],
    ["D", "xx0222"],
    ["C", "x32000"],
    ["G", "320002"],
  ],
  m7: [
    ["E", "020000"],
    ["A", "x02010"],
    ["D", "xx0211"],
    ["F", "131111"],
    ["C", "x35343"],
  ],
  mMaj7: [
    ["E", "021000"],
    ["A", "x02110"],
    ["D", "xx0221"],
  ],
  m7b5: [
    ["A", "x0101x"],
    ["D", "xx0111"],
    ["B", "x2323x"],
  ],
  dim7: [
    ["D", "xx0101"],
    ["A", "x01212"],
    ["B", "x2313x"],
  ],
  add9: [
    ["C", "x32030"],
    ["E", "024100"],
    ["G", "320203"],
  ],
  "9": [
    ["E", "020102"],
    ["C", "x3233x"],
    ["C", "x32333"],
  ],
  m9: [
    ["E", "020002"],
    ["C", "x3133x"],
    ["C", "x31333"],
  ],
  maj9: [
    ["E", "021102"],
    ["C", "x3243x"],
    ["C", "x32430"],
  ],
  "11": [
    ["C", "x33333"],
    ["E", "000202"],
    ["A", "x00000"],
  ],
  "13": [
    ["E", "020122"],
    ["F", "1x1233"],
    ["C", "x32335"],
  ],
};
const OPEN = [40, 45, 50, 55, 59, 64];

type Voicing = { root: number; midis: number[] };

const mod12 = (n: number) => ((n % 12) + 12) % 12;

function readShape([root, frets]: [string, string]): Voicing {
  const midis = [...frets].flatMap((f, i) => (f === "x" ? [] : [OPEN[i] + Number(f)]));
  return { root: NAMES.indexOf(root), midis };
}

function checkShapes(): void {
  for (const [type, shapes] of Object.entries(SHAPES)) {
    const allowed = new Set(TYPES[type].flat().map(mod12));
    for (const shape of shapes) {
      const { root, midis } = readShape(shape);
      const heard = new Set(midis.map((m) => mod12(m - root)));
      const extra = [...heard].filter((p) => !allowed.has(p));
      const missing = [...allowed].filter(
        (p) =>
          !heard.has(p) && p !== 7 && !(type === "11" && p === 4) && !(type === "13" && p === 2),
      );
      if (extra.length || missing.length) {
        throw new Error(`${type} ${shape.join(" ")}: extra ${extra}, missing ${missing}`);
      }
    }
  }
}

// A fixed seed, so the same command always gives the same chords.
let seed = 20261231;
function random(): number {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}
const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)];

type Pool = { midi: number; samples: Float32Array }[];

async function loadPool(folder: string, minSeconds: number): Promise<Pool> {
  const pool: Pool = [];
  for (const file of readdirSync(folder).sort()) {
    const note = /^note_([^_]+)_.*\.wav$/.exec(file);
    const parsed = note && parseNoteName(note[1]);
    if (!parsed) continue;
    const samples = await decodeAudioFile(join(folder, file));
    if (samples.length >= minSeconds * RATE) pool.push({ midi: parsed.midi, samples });
  }
  return pool;
}

// The nearest recorded note, resampled to the pitch asked for.
function noteAt(pool: Pool, midi: number): Float32Array {
  const best = Math.min(...pool.map((n) => Math.abs(n.midi - midi)));
  const { midi: from, samples } = pick(pool.filter((n) => Math.abs(n.midi - midi) === best));
  const ratio = 2 ** ((midi - from) / 12);
  const out = new Float32Array(Math.floor((samples.length - 1) / ratio));
  let peak = 1e-6;
  for (let i = 0; i < out.length; i++) {
    const x = i * ratio;
    const k = Math.floor(x);
    out[i] = samples[k] + (samples[k + 1] - samples[k]) * (x - k);
    peak = Math.max(peak, Math.abs(out[i]));
  }
  for (let i = 0; i < out.length; i++) out[i] /= peak;
  return out;
}

// leftovers: open strings and the last chord ring on, much quieter, under what
// is played. The training sounds have that, the test sounds are clean.
function mix(pool: Pool, midis: number[], spreadMs: number, leftovers: boolean): Float32Array {
  const lead = 0.1 * RATE;
  const out = new Float32Array(Math.round(1.6 * RATE));
  const ringing = leftovers
    ? [...Array(Math.floor(random() * 4))].map(() => 45 + Math.floor(random() * 28))
    : [];
  [...midis, ...ringing].forEach((midi, i) => {
    const quiet = i >= midis.length;
    const note = noteAt(pool, midi);
    const start = quiet ? 0 : Math.round(lead + (i * spreadMs * RATE) / 1000);
    const level = quiet ? 0.03 + 0.17 * random() : 0.5 + 0.5 * random();
    const length = Math.min(note.length, out.length - start);
    // A short fade where a recording ends, so the cut makes no click.
    for (let k = 0; k < length; k++) {
      out[start + k] += note[k] * level * Math.min(1, (length - k) / 2400);
    }
  });
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-6);
  return out.map((v) => (v / peak) * 0.4);
}

function wav(samples: Float32Array): Buffer {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + samples.length * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => b.writeInt16LE(Math.round(v * 32767), 44 + i * 2));
  return b;
}

function pianoVoicing(type: string, root: number): Voicing {
  const steps = [...pick(TYPES[type])];
  const base = 48 + root + (random() < 0.25 ? 12 : 0) - (root > 7 ? 12 : 0);
  if (INVERTIBLE.has(type)) {
    for (let turns = Math.floor(random() * steps.length); turns > 0; turns--) {
      steps.push(steps.shift()! + 12);
    }
  }
  const midis = steps.map((s) => base + s);
  // Left hand: the lowest note again, one or two octaves down.
  if (random() < 0.5) midis.unshift(midis[0] - 12);
  return { root, midis };
}

function guitarVoicing(type: string, root: number): Voicing {
  const shape = readShape(pick(SHAPES[type]));
  const up = mod12(root - shape.root);
  return { root, midis: shape.midis.map((m) => m + up) };
}

async function build(folder: string, instrument: string, set: string, count: number) {
  const guitar = instrument === "guitar";
  const pool = await loadPool(
    join(folder, guitar ? `${set}-note` : "piano-loud"),
    guitar ? 0.9 : 1.5,
  );
  const out = join(folder, `${set}-mix-${instrument}`);
  mkdirSync(out, { recursive: true });
  let take = 0;
  for (const type of Object.keys(TYPES)) {
    // Power chords are what a third heard by mistake spoils, so more of them.
    for (let i = 0; i < (type === "5" && set === "work" ? count * 4 : count); i++) {
      const root = guitar ? i % 12 : (2 * i + (set === "check" ? 1 : 0)) % 12;
      const { midis } = guitar ? guitarVoicing(type, root) : pianoVoicing(type, root);
      const bass = mod12(Math.min(...midis));
      const name = `${NAMES[root]}${type}${bass === root ? "" : `-${NAMES[bass]}`}`;
      const samples = mix(pool, midis, guitar ? 5 + 20 * random() : 8 * random(), set === "work");
      take++;
      const file = `chord_${name}_${instrument}_mix_${String(take).padStart(4, "0")}.wav`;
      writeFileSync(join(out, file), wav(samples));
    }
  }
  console.log(`${take} files in ${out}`);
}

const [folder, perType] = process.argv.slice(2);
if (!folder || !(Number(perType) > 0)) {
  console.error("Usage: bun scripts/score/mix-chords.ts <sound folder> <per type>");
  process.exit(1);
}
checkShapes();
for (const instrument of ["guitar", "piano"]) {
  await build(folder, instrument, "work", Number(perType));
  await build(folder, instrument, "check", Math.min(24, Number(perType)));
}
