import { describe, expect, test } from "bun:test";
import { parseFilename } from "./filename";
import { findSoundOnsetMs } from "./replay";
import { compareReports, summarizeScores } from "./summary";
import type { FileScore, ParsedRecording, ReplayResult, ScoreReport } from "./types";
import { combineNoneScores, scoreReplay } from "./verdict";

function mustParse(file: string): ParsedRecording {
  const res = parseFilename(file);
  if (!res.ok) throw new Error(res.reason);
  return res.value;
}

describe("findSoundOnsetMs", () => {
  test("finds the first 10 ms block above 0.01 RMS sustained for four blocks", () => {
    const sr = 48000;
    const block = sr / 100; // 480 samples = 10 ms
    const samples = new Float32Array(sr); // 1 second

    // A 20 ms click at 100 ms (only 2 blocks) must be ignored.
    for (let i = 10 * block; i < 12 * block; i++) samples[i] = 0.2;

    // Sustained tone starting at 250 ms (block 25) for 100 ms.
    for (let i = 25 * block; i < 35 * block; i++) samples[i] = 0.05;

    expect(findSoundOnsetMs(samples, sr)).toBe(250);
  });

  test("returns null for quiet audio below 0.01 RMS", () => {
    const samples = new Float32Array(48000).fill(0.005);
    expect(findSoundOnsetMs(samples, 48000)).toBeNull();
  });
});

describe("scoreReplay: verdict rules", () => {
  test("marks right when the expected note is on screen the longest after onset", () => {
    const parsed = mustParse("note_E2_guitar_phone_01.m4a");
    const replay: ReplayResult = {
      onsetMs: 100,
      durationMs: 2000,
      events: [
        { timeMs: 140, shown: { key: "midi:52", label: "E3", midi: 52 } },
        { timeMs: 220, shown: { key: "midi:40", label: "E2", midi: 40 } },
      ],
      centsSamples: [0.5, 1.2, 2.5],
    };

    const score = scoreReplay(parsed, replay);
    expect(score.verdict).toBe("right");
    expect(score.shown).toBe("E2");
    expect(score.firstRightMs).toBe(120);
    expect(score.wrongMs).toBe(80);
    expect(score.medianCents).toBe(1.2);
  });

  test("marks wrong when the note has the wrong octave", () => {
    const parsed = mustParse("note_E2_guitar_phone_01.m4a");
    const replay: ReplayResult = {
      onsetMs: 100,
      durationMs: 2000,
      events: [{ timeMs: 200, shown: { key: "midi:52", label: "E3", midi: 52 } }],
      centsSamples: [],
    };

    const score = scoreReplay(parsed, replay);
    expect(score.verdict).toBe("wrong");
    expect(score.shown).toBe("E3");
    expect(score.firstRightMs).toBeNull();
    expect(score.wrongMs).toBe(1800);
    expect(score.medianCents).toBeNull();
  });

  test("marks unsure when total shown time is under 150 ms", () => {
    const parsed = mustParse("chord_Am_guitar_phone_01.m4a");
    const replay: ReplayResult = {
      onsetMs: 100,
      durationMs: 2000,
      events: [
        { timeMs: 200, shown: { key: "chord:9:min", label: "Am" } },
        { timeMs: 340, shown: null },
      ],
      centsSamples: [],
    };

    const score = scoreReplay(parsed, replay);
    expect(score.verdict).toBe("unsure");
  });

  test("counts no answer (under 150 ms shown) as right for none files, and >= 150 ms as wrong", () => {
    const parsed = mustParse("none_talking_room_phone_01.m4a");

    const quiet = scoreReplay(parsed, {
      onsetMs: 50,
      durationMs: 2000,
      events: [
        { timeMs: 300, shown: { key: "midi:60", label: "C4", midi: 60 } },
        { timeMs: 400, shown: null },
      ],
      centsSamples: [],
    });
    expect(quiet.verdict).toBe("right");
    expect(quiet.wrongMs).toBe(100);

    const falseHit = scoreReplay(parsed, {
      onsetMs: 50,
      durationMs: 2000,
      events: [
        { timeMs: 300, shown: { key: "chord:0:maj", label: "C" } },
        { timeMs: 600, shown: null },
      ],
      centsSamples: [],
    });
    expect(falseHit.verdict).toBe("wrong");
    expect(falseHit.wrongMs).toBe(300);

    const combined = combineNoneScores(quiet, falseHit);
    expect(combined.verdict).toBe("wrong");
    expect(combined.shown).toBe("C (chord)");
  });

  test("matches enharmonic chords and ignores bass note for scoring", () => {
    const parsed = mustParse("chord_Dbm-Ab_piano_phone_01.m4a");
    const replay: ReplayResult = {
      onsetMs: 100,
      durationMs: 1500,
      events: [{ timeMs: 200, shown: { key: "chord:1:min", label: "C#m" } }],
      centsSamples: [],
    };

    const score = scoreReplay(parsed, replay);
    expect(score.verdict).toBe("right");
    expect(score.expected).toBe("C#m/G#");
    expect(score.bassNote).toBe("G#");
  });
});

describe("compareReports", () => {
  function makeScore(file: string, verdict: FileScore["verdict"]): FileScore {
    return {
      file,
      kind: "chord",
      expected: "C",
      chordType: "maj",
      bassNote: null,
      instrument: "guitar",
      device: "phone",
      take: "01",
      shown: verdict === "unsure" ? null : verdict === "right" ? "C" : "Am",
      verdict,
      onsetMs: 100,
      firstRightMs: verdict === "right" ? 120 : null,
      wrongMs: verdict === "wrong" ? 1000 : 0,
      medianCents: null,
      durationMs: 2000,
    };
  }

  function makeReport(files: FileScore[]): ScoreReport {
    return {
      version: 1,
      timestamp: "2026-12-23T00:00:00.000Z",
      folder: "recordings",
      mode: "auto",
      sampleRate: 48000,
      fftSize: 8192,
      files,
      unparsed: [],
      summary: summarizeScores(files),
    };
  }

  test("orders changed verdicts with worst regressions first", () => {
    const before = makeReport([
      makeScore("a.wav", "wrong"),
      makeScore("b.wav", "right"),
      makeScore("c.wav", "right"),
      makeScore("d.wav", "unsure"),
      makeScore("e.wav", "right"),
    ]);
    const now = makeReport([
      makeScore("a.wav", "right"), // improved +2
      makeScore("b.wav", "unsure"), // regressed -1 (from right)
      makeScore("c.wav", "wrong"), // regressed -2 (worst)
      makeScore("d.wav", "wrong"), // regressed -1 (from unsure)
      makeScore("e.wav", "right"), // unchanged
    ]);

    const cmp = compareReports("before", before, now);
    expect(cmp.changes.map((c) => `${c.file}:${c.beforeVerdict}->${c.nowVerdict}`)).toEqual([
      "c.wav:right->wrong",
      "b.wav:right->unsure",
      "d.wav:unsure->wrong",
      "a.wav:wrong->right",
    ]);
  });
});
