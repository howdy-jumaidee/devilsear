// Cuts open recordings into short files named the way the scoring script
// wants them. They stand in until our own recordings exist, and stay useful
// after that: real guitar and piano, by other hands and on other microphones.
//
//   bun scripts/score/public-sounds.ts <downloads> <out folder> [per type]
//
// "Per type" keeps that many of each chord type and three times as many
// notes, picked evenly, so a run takes a minute and rare types count too.
//
// The downloads (see recordings/README.md) are not in the repo:
//   guitarset/ann/*.jams and guitarset/audio/*_mic.wav   GuitarSet, CC BY 4.0
//   iowa/Piano.mf.*.aiff                                 University of Iowa MIS, free for any use

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Item = { time: number; duration: number; value: unknown };
type Jams = { annotations: { namespace: string; data: Item[] }[] };

const NAMES = ["C", "Cs", "D", "Ds", "E", "F", "Fs", "G", "Gs", "A", "As", "B"];

// Harte names to ours. Only plain chords: anything with added or missing
// notes in brackets is left out, since its right name is a matter of taste.
const TYPES: Record<string, string> = {
  maj: "",
  min: "m",
  "7": "7",
  maj7: "maj7",
  min7: "m7",
  hdim7: "m7b5",
  maj6: "6",
  min6: "m6",
  sus2: "sus2",
  sus4: "sus4",
  dim: "dim",
  dim7: "dim7",
  aug: "aug",
  "9": "9",
  "(1,5)": "5",
};

const [source, out, limit] = process.argv.slice(2);
const perType = limit ? Number(limit) : Infinity;
if (!source || !out || !(perType > 0)) {
  console.error("Usage: bun scripts/score/public-sounds.ts <downloads> <out> [per type]");
  process.exit(1);
}

type Cut = { from: string; start: number; seconds: number; folder: string; name: string };
const groups = new Map<string, Cut[]>();
function plan(group: string, item: Cut): void {
  const key = `${item.folder} ${group}`;
  groups.set(key, [...(groups.get(key) ?? []), item]);
}

function cut({ from, start, seconds, folder, name }: Cut): void {
  mkdirSync(join(out, folder), { recursive: true });
  const target = join(out, folder, `${name}.wav`);
  const args = ["-v", "error", "-y", "-ss", String(start), "-t", String(seconds), "-i", from];
  const done = spawnSync("ffmpeg", [...args, "-ac", "1", "-ar", "48000", target]);
  if (done.status !== 0) throw new Error(`ffmpeg failed on ${from}: ${done.stderr}`);
}

const take = (player: number, n: number) => String(player * 1000 + n).padStart(4, "0");

// Players 0 to 2 are for working on the engine, 3 to 5 are only for checking
// it. Tuning on the same sounds that give the score would flatter it.
const folderFor = (player: number) => (player < 3 ? "work" : "check");

const annDir = join(source, "guitarset", "ann");
const counters = new Map<number, number>();
for (const file of existsSync(annDir) ? readdirSync(annDir).sort() : []) {
  if (!file.endsWith(".jams")) continue;
  const audio = join(source, "guitarset", "audio", file.replace(".jams", "_mic.wav"));
  if (!existsSync(audio)) continue;
  const player = Number(file.slice(0, 2));
  const next = () => {
    const n = counters.get(player) ?? 0;
    counters.set(player, n + 1);
    return take(player, n);
  };
  const jams = JSON.parse(readFileSync(join(annDir, file), "utf8")) as Jams;

  if (file.includes("_comp")) {
    // The first chord track is what the player was asked for, the second is
    // what they played. The second one is the truth.
    const played = jams.annotations.filter((a) => a.namespace === "chord")[1];
    for (const { time, duration, value } of played?.data ?? []) {
      const match = /^([A-G]#?):([^/]+)/.exec(String(value));
      const type = match && TYPES[match[2]];
      if (type === undefined || type === null || duration < 1.2) continue;
      const root = match![1].replace("#", "s");
      const name = `chord_${root}${type}_guitar_mic_${next()}`;
      plan(type, {
        from: audio,
        start: time,
        seconds: Math.min(duration, 3),
        folder: `${folderFor(player)}-chord`,
        name,
      });
    }
  } else {
    // Notes that ring alone for a while. Six tracks, one per string.
    const notes = jams.annotations
      .filter((a) => a.namespace === "note_midi")
      .flatMap((a) => a.data)
      .sort((a, b) => a.time - b.time);
    const end = (n: Item) => n.time + n.duration;
    for (const n of notes) {
      if (n.duration < 0.6) continue;
      const alone = notes.every((o) => o === n || end(o) < n.time + 0.03 || o.time > end(n) - 0.03);
      if (!alone) continue;
      const midi = Math.round(Number(n.value));
      const name = `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
      plan("note", {
        from: audio,
        start: n.time,
        seconds: Math.min(n.duration, 3),
        folder: `${folderFor(player)}-note`,
        name: `note_${name}_guitar_mic_${next()}`,
      });
    }
  }
}

const iowa = join(source, "iowa");
for (const file of existsSync(iowa) ? readdirSync(iowa).sort() : []) {
  const match = /^Piano\.mf\.([A-G]b?\d)\.aiff$/.exec(file);
  if (!match) continue;
  const name = `note_${match[1]}_piano_studio_01`;
  plan("note", { from: join(iowa, file), start: 0, seconds: 4, folder: "piano-note", name });
}

let written = 0;
for (const [group, items] of groups) {
  const max = group.endsWith(" note") ? perType * 3 : perType;
  const step = Math.max(1, items.length / max);
  for (let i = 0; Math.floor(i) < items.length; i += step) {
    cut(items[Math.floor(i)]);
    written++;
  }
}
console.log(`${written} files in ${out}`);
