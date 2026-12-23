import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runCli } from "./index";
import type { ScoreComparison, ScoreReport } from "./types";

const SAMPLE_RATE = 48000;

/**
 * Writes a mono 16 bit PCM WAV file from float samples in [-1, 1].
 * Synthetic audio here proves only that the scoring pipeline runs end to end;
 * it is never a score of real detection quality.
 */
function writeWav(filePath: string, samples: Float32Array, sampleRate: number): void {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); // PCM header size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, buf);
}

function makeToneSamples(
  freqs: number[],
  durationSec: number,
  leadSilenceSec = 0.15,
  amp = 0.25,
): Float32Array {
  const total = Math.round(durationSec * SAMPLE_RATE);
  const start = Math.round(leadSilenceSec * SAMPLE_RATE);
  const out = new Float32Array(total);
  const perTone = amp / freqs.length;
  for (let i = start; i < total; i++) {
    const t = (i - start) / SAMPLE_RATE;
    let sum = 0;
    for (const f of freqs) sum += perTone * Math.sin(2 * Math.PI * f * t);
    out[i] = sum;
  }
  return out;
}

// CI has no ffmpeg and installing it takes minutes. The local check, which is
// run before every merge, does have it.
const hasFfmpeg = Bun.which("ffmpeg") !== null;

describe("score script end to end (synthetic audio proves the script works, not a real score)", () => {
  test.skipIf(!hasFfmpeg)(
    "scores synthetic note, chord and silence WAVs, saves baseline and compares",
    async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "devilsear-score-e2e-"));
      try {
        // Synthetic sound proves the script works and is not a score.
        // 1. Single note A4 (440 Hz)
        writeWav(
          path.join(dir, "note_A4_guitar_phone_01.wav"),
          makeToneSamples([440], 1.4, 0.15, 0.4),
          SAMPLE_RATE,
        );
        // 2. C major triad (C3, E3, G3, C4)
        writeWav(
          path.join(dir, "chord_C_guitar_phone_01.wav"),
          makeToneSamples([130.81, 164.81, 196.0, 261.63], 1.4, 0.15, 0.45),
          SAMPLE_RATE,
        );
        // 3. Silence (none)
        writeWav(
          path.join(dir, "none_room_room_phone_01.wav"),
          new Float32Array(Math.round(1.0 * SAMPLE_RATE)),
          SAMPLE_RATE,
        );
        // 4. Unparsed filename that must be listed, never silently skipped.
        writeWav(
          path.join(dir, "badname.wav"),
          new Float32Array(Math.round(0.2 * SAMPLE_RATE)),
          SAMPLE_RATE,
        );

        const outSave: string[] = [];
        const errSave: string[] = [];
        const saveCode = await runCli([dir, "--save", "before", "--json"], {
          stdout: (s) => outSave.push(s),
          stderr: (s) => errSave.push(s),
        });

        expect(saveCode).toBe(0);
        expect(errSave).toHaveLength(0);

        const savedPath = path.join(dir, "scores", "before.json");
        expect(fs.existsSync(savedPath)).toBe(true);

        const report = JSON.parse(outSave.join("\n")) as ScoreReport;
        expect(report.files).toHaveLength(3);
        expect(report.unparsed).toHaveLength(1);
        expect(report.unparsed[0].file).toBe("badname.wav");

        const byFile = new Map(report.files.map((f) => [f.file, f]));
        expect(byFile.get("note_A4_guitar_phone_01.wav")?.verdict).toBe("right");
        expect(byFile.get("note_A4_guitar_phone_01.wav")?.medianCents).toBeLessThan(2);
        expect(byFile.get("chord_C_guitar_phone_01.wav")?.verdict).toBe("right");
        expect(byFile.get("none_room_room_phone_01.wav")?.verdict).toBe("right");

        // Edit the saved baseline to simulate a verdict change and run --compare.
        const saved = JSON.parse(fs.readFileSync(savedPath, "utf8")) as ScoreReport;
        const chordBefore = saved.files.find((f) => f.file === "chord_C_guitar_phone_01.wav")!;
        chordBefore.verdict = "wrong";
        chordBefore.shown = "Am";
        fs.writeFileSync(savedPath, JSON.stringify(saved, null, 2));

        const outCmp: string[] = [];
        const errCmp: string[] = [];
        const cmpCode = await runCli([dir, "--compare", "before", "--json"], {
          stdout: (s) => outCmp.push(s),
          stderr: (s) => errCmp.push(s),
        });

        expect(cmpCode).toBe(0);
        expect(errCmp).toHaveLength(0);
        const cmpPayload = JSON.parse(outCmp.join("\n")) as ScoreReport & {
          comparison: ScoreComparison;
        };
        expect(cmpPayload.comparison.changes).toHaveLength(1);
        expect(cmpPayload.comparison.changes[0].file).toBe("chord_C_guitar_phone_01.wav");
        expect(cmpPayload.comparison.changes[0].beforeVerdict).toBe("wrong");
        expect(cmpPayload.comparison.changes[0].nowVerdict).toBe("right");

        // Also verify human readable text output runs cleanly with --compare.
        const outText: string[] = [];
        const textCode = await runCli([dir, "--compare", "before"], {
          stdout: (s) => outText.push(s),
          stderr: () => {},
        });
        expect(textCode).toBe(0);
        const rendered = outText.join("\n");
        expect(rendered).toContain("note_A4_guitar_phone_01.wav");
        expect(rendered).toContain('Comparison against "before"');
        expect(rendered).toContain("Unparsed files");
        expect(rendered).toContain("badname.wav");
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  test("returns exit code 1 with guidance on empty folder or bad usage", async () => {
    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), "devilsear-score-empty-"));
    try {
      const errEmpty: string[] = [];
      const codeEmpty = await runCli([emptyDir], {
        stdout: () => {},
        stderr: (s) => errEmpty.push(s),
      });
      expect(codeEmpty).toBe(1);
      expect(errEmpty.join("\n")).toContain("No audio recordings found");

      const errUsage: string[] = [];
      const codeUsage = await runCli(["--mode", "invalid"], {
        stdout: () => {},
        stderr: (s) => errUsage.push(s),
      });
      expect(codeUsage).toBe(1);
      expect(errUsage.join("\n")).toContain("--mode");
    } finally {
      fs.rmSync(emptyDir, { recursive: true, force: true });
    }
  });
});
