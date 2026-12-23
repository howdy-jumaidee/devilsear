import { BASIC_CHORD_TYPES, CHORD_TYPES, isChordTypeKnownByEngine } from "./filename";
import type {
  ChordType,
  ChordTypeSummary,
  FileScore,
  GroupCounts,
  ScoreComparison,
  ScoreReport,
  ScoreSummary,
  Verdict,
  VerdictChange,
} from "./types";
import { median } from "./verdict";

export const PRD_TARGETS = {
  noteRightPct: 99,
  chordBasicRightWhenShownPct: 95,
  chordOtherRightWhenShownPct: 85,
  chordGetsAnswerPct: 85,
  firstRightMs: 150,
  medianCents: 2,
} as const;

function pct(num: number, den: number): number | null {
  if (den === 0) return null;
  return Math.round((num / den) * 1000) / 10;
}

export function countGroup(files: FileScore[]): GroupCounts {
  let right = 0;
  let wrong = 0;
  let unsure = 0;
  for (const f of files) {
    if (f.verdict === "right") right++;
    else if (f.verdict === "wrong") wrong++;
    else unsure++;
  }
  const total = files.length;
  const answered = right + wrong;
  return {
    total,
    right,
    wrong,
    unsure,
    rightPct: pct(right, total),
    rightWhenShownPct: pct(right, answered),
    getsAnswerPct: pct(answered, total),
  };
}

function groupByKey(
  files: FileScore[],
  pick: (f: FileScore) => string,
): Record<string, GroupCounts> {
  const buckets = new Map<string, FileScore[]>();
  for (const f of files) {
    const key = pick(f);
    const list = buckets.get(key);
    if (list) list.push(f);
    else buckets.set(key, [f]);
  }
  const result: Record<string, GroupCounts> = {};
  for (const key of [...buckets.keys()].sort()) {
    result[key] = countGroup(buckets.get(key)!);
  }
  return result;
}

export function summarizeScores(files: FileScore[]): ScoreSummary {
  const notes = files.filter((f) => f.kind === "note");
  const chords = files.filter((f) => f.kind === "chord");
  const chordsBasic = chords.filter(
    (f) => f.chordType !== null && BASIC_CHORD_TYPES.has(f.chordType),
  );
  const chordsOther = chords.filter(
    (f) => f.chordType !== null && !BASIC_CHORD_TYPES.has(f.chordType),
  );
  const nones = files.filter((f) => f.kind === "none");

  const chordBuckets = new Map<ChordType, FileScore[]>();
  for (const f of chords) {
    if (!f.chordType) continue;
    const list = chordBuckets.get(f.chordType);
    if (list) list.push(f);
    else chordBuckets.set(f.chordType, [f]);
  }

  const byChordType: ChordTypeSummary[] = [];
  for (const type of CHORD_TYPES) {
    const group = chordBuckets.get(type);
    if (!group || group.length === 0) continue;
    byChordType.push({
      chordType: type,
      knownByEngine: isChordTypeKnownByEngine(type),
      ...countGroup(group),
    });
  }

  const firstRightValues = files.map((f) => f.firstRightMs).filter((v): v is number => v !== null);
  const wrongMsValues = files.map((f) => f.wrongMs);
  const centsValues = notes.map((f) => f.medianCents).filter((v): v is number => v !== null);

  const medFirst = median(firstRightValues);
  const medWrong = median(wrongMsValues);
  const medCents = median(centsValues);

  return {
    totalFiles: files.length,
    byKind: {
      note: countGroup(notes),
      chord: countGroup(chords),
      chordBasic: countGroup(chordsBasic),
      chordOther: countGroup(chordsOther),
      none: countGroup(nones),
    },
    byChordType,
    byInstrument: groupByKey(files, (f) => f.instrument),
    byDevice: groupByKey(files, (f) => f.device),
    medians: {
      firstRightMs: medFirst !== null ? Math.round(medFirst) : null,
      wrongMs: medWrong !== null ? Math.round(medWrong) : null,
      cents: medCents !== null ? Math.round(medCents * 10) / 10 : null,
    },
  };
}

const VERDICT_RANK: Record<Verdict, number> = {
  wrong: 0,
  unsure: 1,
  right: 2,
};

/**
 * Compares a current report against a saved baseline and lists every file
 * whose verdict changed, sorted with the worst regressions first.
 */
export function compareReports(
  name: string,
  before: ScoreReport,
  now: ScoreReport,
): ScoreComparison {
  const beforeMap = new Map(before.files.map((f) => [f.file, f]));
  const nowMap = new Map(now.files.map((f) => [f.file, f]));

  const changes: VerdictChange[] = [];
  const added: string[] = [];
  const removed: string[] = [];

  for (const current of now.files) {
    const prev = beforeMap.get(current.file);
    if (!prev) {
      added.push(current.file);
      continue;
    }
    if (prev.verdict !== current.verdict) {
      changes.push({
        file: current.file,
        kind: current.kind,
        expected: current.expected,
        beforeVerdict: prev.verdict,
        nowVerdict: current.verdict,
        beforeShown: prev.shown,
        nowShown: current.shown,
      });
    }
  }

  for (const prev of before.files) {
    if (!nowMap.has(prev.file)) removed.push(prev.file);
  }

  changes.sort((a, b) => {
    const deltaA = VERDICT_RANK[a.nowVerdict] - VERDICT_RANK[a.beforeVerdict];
    const deltaB = VERDICT_RANK[b.nowVerdict] - VERDICT_RANK[b.beforeVerdict];
    if (deltaA !== deltaB) return deltaA - deltaB;
    const beforeRankDiff = VERDICT_RANK[b.beforeVerdict] - VERDICT_RANK[a.beforeVerdict];
    if (beforeRankDiff !== 0) return beforeRankDiff;
    return a.file.localeCompare(b.file);
  });

  added.sort();
  removed.sort();

  return { name, before: before.summary, changes, added, removed };
}
