import { fmtCents, fmtMs, fmtPct, formatComparison, renderTable } from "./compare-report";
import { PRD_TARGETS } from "./summary";
import type { GroupCounts, ScoreComparison, ScoreReport, ScoreSummary } from "./types";

function formatGroupRows(groups: Record<string, GroupCounts>): string[][] {
  return Object.entries(groups).map(([label, g]) => [
    label,
    String(g.total),
    String(g.right),
    String(g.wrong),
    String(g.unsure),
    fmtPct(g.rightPct),
    fmtPct(g.rightWhenShownPct),
    fmtPct(g.getsAnswerPct),
  ]);
}

function formatSummarySections(summary: ScoreSummary): string[] {
  const lines: string[] = [];
  const { byKind, byChordType, byInstrument, byDevice, medians } = summary;

  lines.push("Totals by kind");
  const kindRows: string[][] = [];
  if (byKind.note.total > 0) {
    kindRows.push([
      "note",
      String(byKind.note.total),
      String(byKind.note.right),
      String(byKind.note.wrong),
      String(byKind.note.unsure),
      `right ${fmtPct(byKind.note.rightPct)} (target ${PRD_TARGETS.noteRightPct}%)`,
    ]);
  }
  if (byKind.chord.total > 0) {
    kindRows.push([
      "chord (all)",
      String(byKind.chord.total),
      String(byKind.chord.right),
      String(byKind.chord.wrong),
      String(byKind.chord.unsure),
      `right when shown ${fmtPct(byKind.chord.rightWhenShownPct)}, gets answer ${fmtPct(byKind.chord.getsAnswerPct)} (target ${PRD_TARGETS.chordGetsAnswerPct}%)`,
    ]);
  }
  if (byKind.chordBasic.total > 0) {
    kindRows.push([
      "chord (maj, min, 7)",
      String(byKind.chordBasic.total),
      String(byKind.chordBasic.right),
      String(byKind.chordBasic.wrong),
      String(byKind.chordBasic.unsure),
      `right when shown ${fmtPct(byKind.chordBasic.rightWhenShownPct)} (target ${PRD_TARGETS.chordBasicRightWhenShownPct}%)`,
    ]);
  }
  if (byKind.chordOther.total > 0) {
    kindRows.push([
      "chord (other)",
      String(byKind.chordOther.total),
      String(byKind.chordOther.right),
      String(byKind.chordOther.wrong),
      String(byKind.chordOther.unsure),
      `right when shown ${fmtPct(byKind.chordOther.rightWhenShownPct)} (target ${PRD_TARGETS.chordOtherRightWhenShownPct}%)`,
    ]);
  }
  if (byKind.none.total > 0) {
    kindRows.push([
      "none",
      String(byKind.none.total),
      String(byKind.none.right),
      String(byKind.none.wrong),
      String(byKind.none.unsure),
      `right ${fmtPct(byKind.none.rightPct)} (target 100%)`,
    ]);
  }
  lines.push(
    renderTable(
      ["Kind", "Files", "Right", "Wrong", "Unsure", "Score and PRD target"],
      kindRows,
      new Set([1, 2, 3, 4]),
    ),
  );

  if (byChordType.length > 0) {
    lines.push("", "Totals by chord type");
    const rows = byChordType.map((c) => [
      c.chordType,
      String(c.total),
      String(c.right),
      String(c.wrong),
      String(c.unsure),
      fmtPct(c.rightWhenShownPct),
      fmtPct(c.getsAnswerPct),
      c.knownByEngine ? "" : "not known yet",
    ]);
    lines.push(
      renderTable(
        ["Type", "Files", "Right", "Wrong", "Unsure", "Right shown", "Gets answer", "Status"],
        rows,
        new Set([1, 2, 3, 4, 5, 6]),
      ),
    );
  }

  if (Object.keys(byInstrument).length > 0) {
    lines.push("", "Totals by instrument");
    lines.push(
      renderTable(
        ["Instrument", "Files", "Right", "Wrong", "Unsure", "Right", "Right shown", "Gets answer"],
        formatGroupRows(byInstrument),
        new Set([1, 2, 3, 4, 5, 6, 7]),
      ),
    );
  }

  if (Object.keys(byDevice).length > 0) {
    lines.push("", "Totals by device");
    lines.push(
      renderTable(
        ["Device", "Files", "Right", "Wrong", "Unsure", "Right", "Right shown", "Gets answer"],
        formatGroupRows(byDevice),
        new Set([1, 2, 3, 4, 5, 6, 7]),
      ),
    );
  }

  lines.push("", "Medians");
  lines.push(
    renderTable(
      ["Metric", "Value", "PRD target"],
      [
        [
          "Time to first right answer",
          fmtMs(medians.firstRightMs),
          `under ${PRD_TARGETS.firstRightMs} ms`,
        ],
        ["Wrong time on screen", fmtMs(medians.wrongMs), "0 ms"],
        ["Note tuning error", fmtCents(medians.cents), `under ${PRD_TARGETS.medianCents} cents`],
      ],
      new Set([1]),
    ),
  );

  return lines;
}

export function formatReport(report: ScoreReport, comparison?: ScoreComparison): string {
  const sections: string[] = [];

  const fileRows = report.files.map((f) => [
    f.file,
    f.kind,
    f.expected,
    f.shown ?? "(none)",
    f.verdict,
    fmtMs(f.firstRightMs),
    fmtMs(f.wrongMs),
    f.kind === "note" ? fmtCents(f.medianCents) : "",
  ]);
  sections.push(
    renderTable(
      ["File", "Kind", "Expected", "Shown", "Verdict", "First right", "Wrong time", "Cents"],
      fileRows,
      new Set([5, 6, 7]),
    ),
  );

  sections.push("", ...formatSummarySections(report.summary));

  if (comparison) {
    sections.push("", ...formatComparison(report.summary, comparison));
  }

  if (report.unparsed.length > 0) {
    sections.push("", "Unparsed files (not scored)");
    sections.push(
      renderTable(
        ["File", "Reason"],
        report.unparsed.map((u) => [u.file, u.reason]),
      ),
    );
  }

  return sections.join("\n");
}
