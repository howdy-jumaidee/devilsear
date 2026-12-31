// Turns sound files into training rows for the chord model.
//
//   bun scripts/chord-model/features.ts <out prefix> <folder> ...
//
// Writes <prefix>.f32 (the features, one row per moment) and <prefix>.json (per
// row: file, chord root, type and bass). Every file is read twice: as it is, and
// the way a phone on a music stand hears it, with weak bass and some noise.

import { readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { CHORD_FEATURE_COUNT, chordFeatures } from "../../src/lib/chord-features";
import { decodeAudioFile } from "../score/decode";
import { createAnalyserFft } from "../score/fft";
import { parseFilename } from "../score/filename";
import { findSoundOnsetMs } from "../score/replay";

const RATE = 48_000;
const FFT_SIZE = 8192;
const [prefix, ...folders] = process.argv.slice(2);
const shard = Number(process.env.SHARD ?? 0);
const shards = Number(process.env.SHARDS ?? 1);

let seed = 7 + shard;
const random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;

function asPhone(samples: Float32Array): Float32Array {
  const out = new Float32Array(samples.length);
  const a = Math.exp((-2 * Math.PI * (60 + 200 * random())) / RATE);
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  const noise = peak * 0.02 * random();
  let low = 0;
  for (let i = 0; i < samples.length; i++) {
    low = a * low + (1 - a) * samples[i];
    out[i] = samples[i] - low + noise * (random() * 2 - 1);
  }
  return out;
}

const analyser = createAnalyserFft(FFT_SIZE);
const rows: Float32Array[] = [];
const meta: {
  file: string;
  root: number;
  type: string;
  bass: number;
  phone: boolean;
  at: number;
}[] = [];
const all = folders.flatMap((f) =>
  readdirSync(f)
    .sort()
    .map((x) => join(f, x)),
);

for (let n = shard; n < all.length; n += shards) {
  const parsed = parseFilename(basename(all[n]));
  if (!parsed.ok) continue;
  const p = parsed.value;
  const raw = await decodeAudioFile(all[n]);
  for (const phone of [false, true]) {
    const samples = phone ? asPhone(raw) : raw;
    const onset = ((findSoundOnsetMs(samples, RATE) ?? 0) / 1000) * RATE;
    for (let at = 0.09; at < 1.6; at += at < 0.3 ? 0.05 : 0.12) {
      const end = Math.round(onset + at * RATE);
      if (end > samples.length) break;
      const buf = new Float32Array(FFT_SIZE);
      buf.set(samples.subarray(Math.max(0, end - FFT_SIZE), end), Math.max(0, FFT_SIZE - end));
      let sum = 0;
      for (const v of buf) sum += v * v;
      if (Math.sqrt(sum / FFT_SIZE) < 0.004) continue;
      const row = new Float32Array(CHORD_FEATURE_COUNT);
      if (!chordFeatures(analyser.computeFrequencyDb(buf), RATE, FFT_SIZE, row)) continue;
      rows.push(row);
      const chord = p.kind === "chord";
      meta.push({
        file: join(basename(join(all[n], "..")), basename(all[n])),
        root: chord ? p.rootPc : 0,
        type: chord ? p.chordType : "none",
        bass: chord ? (p.bassPc ?? p.rootPc) : -1,
        phone,
        at: Math.round(at * 1000),
      });
    }
  }
}
const flat = new Float32Array(rows.length * CHORD_FEATURE_COUNT);
rows.forEach((r, i) => flat.set(r, i * CHORD_FEATURE_COUNT));
writeFileSync(`${prefix}.${shard}.f32`, Buffer.from(flat.buffer));
writeFileSync(`${prefix}.${shard}.json`, JSON.stringify(meta));
