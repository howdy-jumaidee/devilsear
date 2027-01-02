export type RecordingKind = "note" | "chord" | "none";

export type ScoreMode = "note" | "chord";

export type ChordType =
  | "maj"
  | "min"
  | "7"
  | "5"
  | "sus2"
  | "sus4"
  | "6"
  | "m6"
  | "maj7"
  | "m7"
  | "dim"
  | "aug"
  | "add9"
  | "9"
  | "m9"
  | "maj9"
  | "m7b5"
  | "dim7"
  | "mMaj7"
  | "11"
  | "13";

export type Verdict = "right" | "wrong" | "unsure";

type RecordingBase = {
  file: string;
  rawName: string;
  instrument: string;
  device: string;
  take: string;
};

export type NoteRecording = RecordingBase & {
  kind: "note";
  midi: number;
  pitchClass: number;
  octave: number;
  key: string;
  label: string;
};

export type ChordRecording = RecordingBase & {
  kind: "chord";
  rootPc: number;
  chordType: ChordType;
  bassPc: number | null;
  bassName: string | null;
  key: string;
  label: string;
};

export type NoneRecording = RecordingBase & {
  kind: "none";
  key: null;
  label: string;
};

export type ParsedRecording = NoteRecording | ChordRecording | NoneRecording;

export type ShownAnswer = {
  key: string;
  label: string;
  midi?: number;
  /** Keys of the other names shown for the same notes. */
  also?: string[];
  /** The bass note after the slash, when one is shown. */
  bass?: string | null;
};

export type DisplayEvent = {
  timeMs: number;
  shown: ShownAnswer | null;
};

export type ReplayResult = {
  events: DisplayEvent[];
  onsetMs: number | null;
  durationMs: number;
  centsSamples: number[];
};

export type FileScore = {
  file: string;
  kind: RecordingKind;
  expected: string;
  chordType: ChordType | null;
  bassNote: string | null;
  instrument: string;
  device: string;
  take: string;
  shown: string | null;
  /** The right name was the big one, not one of the other names for the same notes. */
  mainName: boolean;
  shownBass: string | null;
  verdict: Verdict;
  onsetMs: number | null;
  firstRightMs: number | null;
  wrongMs: number;
  medianCents: number | null;
  durationMs: number;
};

export type UnparsedFile = {
  file: string;
  reason: string;
};

export type GroupCounts = {
  total: number;
  right: number;
  wrong: number;
  unsure: number;
  rightPct: number | null;
  rightWhenShownPct: number | null;
  getsAnswerPct: number | null;
};

export type ChordTypeSummary = GroupCounts & {
  chordType: ChordType;
  knownByEngine: boolean;
};

export type ScoreSummary = {
  totalFiles: number;
  byKind: {
    note: GroupCounts;
    chord: GroupCounts;
    chordBasic: GroupCounts;
    chordOther: GroupCounts;
    none: GroupCounts;
  };
  byChordType: ChordTypeSummary[];
  byInstrument: Record<string, GroupCounts>;
  byDevice: Record<string, GroupCounts>;
  medians: {
    firstRightMs: number | null;
    wrongMs: number | null;
    cents: number | null;
  };
};

export type ScoreReport = {
  version: 1;
  timestamp: string;
  folder: string;
  mode: ScoreMode | "auto";
  sampleRate: number;
  fftSize: number;
  files: FileScore[];
  unparsed: UnparsedFile[];
  summary: ScoreSummary;
};

export type VerdictChange = {
  file: string;
  kind: RecordingKind;
  expected: string;
  beforeVerdict: Verdict;
  nowVerdict: Verdict;
  beforeShown: string | null;
  nowShown: string | null;
};

export type ScoreComparison = {
  name: string;
  before: ScoreSummary;
  changes: VerdictChange[];
  added: string[];
  removed: string[];
};
