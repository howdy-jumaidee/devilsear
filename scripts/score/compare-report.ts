import type { GroupCounts, ScoreComparison, ScoreSummary } from "./types";

export function fmtPct(v: number | null): string {
  return v === null ? "n/a" : `${v.toFixed(1)}%`;
}

export function fmtMs(v: number | null): string {
  return v === null ? "n/a" : `${v} ms`;
}

export function fmtCents(v: number | null): string {
  return v === null ? "n/a" : `${v.toFixed(1)} c`;
}

export function renderTable(
  headers: string[],
  rows: string[][],
  rightAlign: Set<number> = new Set(),
): string {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)));
  const formatRow = (cols: string[]) =>
    cols
      .map((cell, i) => (rightAlign.has(i) ? cell.padStart(widths[i]) : cell.padEnd(widths[i])))
      .join("  ")
      .trimEnd();
  return [formatRow(headers), ...rows.map(formatRow)].join("\n");
}

function fmtDelta(before: number | null, now: number | null, unit: string): string {
  if (before === null || now === null) return "n/a";
  const diff = Math.round((now - before) * 10) / 10;
  if (diff === 0) return `0${unit}`;
  return `${diff > 0 ? "+" : ""}${diff}${unit}`;
}

function formatGroupComparison(
  title: string,
  name: string,
  before: Record<string, GroupCounts>,
  now: Record<string, GroupCounts>,
): string[] {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(now)])].sort();
  if (keys.length === 0) return [];
  const rows = keys.map((k) => {
    const b = before[k];
    const n = now[k];
    return [
      k,
      b ? fmtPct(b.rightPct) : "n/a",
      n ? fmtPct(n.rightPct) : "n/a",
      fmtDelta(b?.rightPct ?? null, n?.rightPct ?? null, "%"),
      b ? fmtPct(b.rightWhenShownPct) : "n/a",
      n ? fmtPct(n.rightWhenShownPct) : "n/a",
    ];
  });
  return [
    "",
    title,
    renderTable(
      ["Group", `${name} right`, "Now right", "Change", `${name} shown`, "Now shown"],
      rows,
      new Set([1, 2, 3, 4, 5]),
    ),
  ];
}

function formatChordTypeComparison(
  name: string,
  before: ScoreSummary,
  now: ScoreSummary,
): string[] {
  const beforeMap = new Map(before.byChordType.map((c) => [c.chordType, c]));
  const nowMap = new Map(now.byChordType.map((c) => [c.chordType, c]));
  const types = [...new Set([...beforeMap.keys(), ...nowMap.keys()])];
  if (types.length === 0) return [];
  const rows = types.map((t) => {
    const b = beforeMap.get(t);
    const n = nowMap.get(t);
    return [
      t,
      b ? fmtPct(b.rightWhenShownPct) : "n/a",
      n ? fmtPct(n.rightWhenShownPct) : "n/a",
      fmtDelta(b?.rightWhenShownPct ?? null, n?.rightWhenShownPct ?? null, "%"),
      b ? fmtPct(b.getsAnswerPct) : "n/a",
      n ? fmtPct(n.getsAnswerPct) : "n/a",
    ];
  });
  return [
    "",
    "By chord type",
    renderTable(
      ["Type", `${name} shown`, "Now shown", "Change", `${name} ans`, "Now ans"],
      rows,
      new Set([1, 2, 3, 4, 5]),
    ),
  ];
}

export function formatComparison(now: ScoreSummary, cmp: ScoreComparison): string[] {
  const lines: string[] = [`Comparison against "${cmp.name}"`];
  const rows: string[][] = [
    [
      "Notes right",
      fmtPct(cmp.before.byKind.note.rightPct),
      fmtPct(now.byKind.note.rightPct),
      fmtDelta(cmp.before.byKind.note.rightPct, now.byKind.note.rightPct, "%"),
    ],
    [
      "Chords right when shown (maj, min, 7)",
      fmtPct(cmp.before.byKind.chordBasic.rightWhenShownPct),
      fmtPct(now.byKind.chordBasic.rightWhenShownPct),
      fmtDelta(
        cmp.before.byKind.chordBasic.rightWhenShownPct,
        now.byKind.chordBasic.rightWhenShownPct,
        "%",
      ),
    ],
    [
      "Chords right when shown (other)",
      fmtPct(cmp.before.byKind.chordOther.rightWhenShownPct),
      fmtPct(now.byKind.chordOther.rightWhenShownPct),
      fmtDelta(
        cmp.before.byKind.chordOther.rightWhenShownPct,
        now.byKind.chordOther.rightWhenShownPct,
        "%",
      ),
    ],
    [
      "Chords gets an answer",
      fmtPct(cmp.before.byKind.chord.getsAnswerPct),
      fmtPct(now.byKind.chord.getsAnswerPct),
      fmtDelta(cmp.before.byKind.chord.getsAnswerPct, now.byKind.chord.getsAnswerPct, "%"),
    ],
    [
      "None right",
      fmtPct(cmp.before.byKind.none.rightPct),
      fmtPct(now.byKind.none.rightPct),
      fmtDelta(cmp.before.byKind.none.rightPct, now.byKind.none.rightPct, "%"),
    ],
    [
      "Median time to first right",
      fmtMs(cmp.before.medians.firstRightMs),
      fmtMs(now.medians.firstRightMs),
      fmtDelta(cmp.before.medians.firstRightMs, now.medians.firstRightMs, " ms"),
    ],
    [
      "Median wrong time",
      fmtMs(cmp.before.medians.wrongMs),
      fmtMs(now.medians.wrongMs),
      fmtDelta(cmp.before.medians.wrongMs, now.medians.wrongMs, " ms"),
    ],
    [
      "Median note tuning error",
      fmtCents(cmp.before.medians.cents),
      fmtCents(now.medians.cents),
      fmtDelta(cmp.before.medians.cents, now.medians.cents, " c"),
    ],
  ];
  lines.push(renderTable(["Metric", cmp.name, "Now", "Change"], rows, new Set([1, 2, 3])));
  lines.push(...formatChordTypeComparison(cmp.name, cmp.before, now));
  lines.push(
    ...formatGroupComparison("By instrument", cmp.name, cmp.before.byInstrument, now.byInstrument),
  );
  lines.push(...formatGroupComparison("By device", cmp.name, cmp.before.byDevice, now.byDevice));

  lines.push("");
  if (cmp.changes.length === 0) {
    lines.push("Changed verdicts: none");
  } else {
    lines.push("Changed verdicts (worse first)");
    const changeRows = cmp.changes.map((c) => [
      c.file,
      c.expected,
      `${c.beforeVerdict} to ${c.nowVerdict}`,
      `${c.beforeShown ?? "(none)"} to ${c.nowShown ?? "(none)"}`,
    ]);
    lines.push(renderTable(["File", "Expected", "Verdict", "Shown"], changeRows));
  }

  if (cmp.added.length > 0) lines.push(`Added since "${cmp.name}": ${cmp.added.join(", ")}`);
  if (cmp.removed.length > 0) lines.push(`Removed since "${cmp.name}": ${cmp.removed.join(", ")}`);
  return lines;
}
