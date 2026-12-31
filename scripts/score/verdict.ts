import type { FileScore, ParsedRecording, ReplayResult, ShownAnswer, Verdict } from "./types";

export const MIN_SHOWN_MS = 150;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function roundTenth(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Turns recorded display events from one replay into a verdict and timing
 * numbers for a single parsed recording.
 */
export function scoreReplay(parsed: ParsedRecording, replay: ReplayResult): FileScore {
  const evalStartMs = replay.onsetMs ?? 0;
  const durationMs = replay.durationMs;
  const expectedKey = parsed.key;

  const msByKey = new Map<string, { ms: number; shown: ShownAnswer }>();
  let totalShownMs = 0;
  let wrongMs = 0;
  let firstRightAtMs: number | null = null;
  // Names with the same notes count as right when both are on screen (PRD).
  const isRight = (a: ShownAnswer) =>
    expectedKey !== null && (a.key === expectedKey || (a.also ?? []).includes(expectedKey));

  let active: ShownAnswer | null = null;
  let cursorMs = 0;

  const commitInterval = (endMs: number) => {
    const start = Math.max(cursorMs, evalStartMs);
    const end = Math.min(endMs, durationMs);
    if (end <= start || !active) return;

    const span = end - start;
    totalShownMs += span;
    const prev = msByKey.get(active.key);
    if (prev) {
      prev.ms += span;
      prev.shown = active;
    } else msByKey.set(active.key, { ms: span, shown: active });

    if (isRight(active)) {
      if (firstRightAtMs === null) firstRightAtMs = start;
    } else {
      wrongMs += span;
    }
  };

  for (const ev of replay.events) {
    commitInterval(ev.timeMs);
    active = ev.shown;
    cursorMs = ev.timeMs;
  }
  commitInterval(durationMs);

  let longest: { ms: number; shown: ShownAnswer } | null = null;
  let rightMs = 0;
  let longestWrongMs = 0;
  for (const entry of msByKey.values()) {
    if (!longest || entry.ms > longest.ms) longest = entry;
    if (isRight(entry.shown)) rightMs = Math.max(rightMs, entry.ms);
    else longestWrongMs = Math.max(longestWrongMs, entry.ms);
  }

  let verdict: Verdict;
  if (parsed.kind === "none") {
    verdict = totalShownMs < MIN_SHOWN_MS ? "right" : "wrong";
  } else if (totalShownMs < MIN_SHOWN_MS) {
    verdict = "unsure";
  } else {
    // On an exact tie between the right answer and a wrong one, count it as wrong.
    verdict = rightMs > longestWrongMs ? "right" : "wrong";
  }

  const firstRightMs =
    parsed.kind !== "none" && replay.onsetMs !== null && firstRightAtMs !== null
      ? Math.round(firstRightAtMs - replay.onsetMs)
      : null;

  const medCents = parsed.kind === "note" ? median(replay.centsSamples) : null;

  return {
    file: parsed.file,
    kind: parsed.kind,
    expected: parsed.label,
    chordType: parsed.kind === "chord" ? parsed.chordType : null,
    bassNote: parsed.kind === "chord" ? parsed.bassName : null,
    instrument: parsed.instrument,
    device: parsed.device,
    take: parsed.take,
    shown: longest?.shown.label ?? null,
    mainName: longest !== null && longest.shown.key === expectedKey,
    shownBass: longest?.shown.bass ?? null,
    verdict,
    onsetMs: replay.onsetMs,
    firstRightMs,
    wrongMs: Math.round(wrongMs),
    medianCents: medCents !== null ? roundTenth(medCents) : null,
    durationMs: Math.round(durationMs),
  };
}

/**
 * When scoring in auto mode, a "none" recording is checked in both note and
 * chord modes so false positives in either detector are caught.
 */
export function combineNoneScores(noteScore: FileScore, chordScore: FileScore): FileScore {
  const bothRight = noteScore.verdict === "right" && chordScore.verdict === "right";
  const shownParts: string[] = [];
  if (noteScore.verdict === "wrong" && noteScore.shown) {
    shownParts.push(`${noteScore.shown} (note)`);
  }
  if (chordScore.verdict === "wrong" && chordScore.shown) {
    shownParts.push(`${chordScore.shown} (chord)`);
  }
  const fallbackShown =
    noteScore.wrongMs >= chordScore.wrongMs ? noteScore.shown : chordScore.shown;

  return {
    ...noteScore,
    verdict: bothRight ? "right" : "wrong",
    shown: shownParts.length > 0 ? shownParts.join(", ") : fallbackShown,
    wrongMs: Math.max(noteScore.wrongMs, chordScore.wrongMs),
  };
}
