import path from "node:path";
import { NOTE_NAMES } from "../../src/lib/audio-engine";
import { parseChord } from "../../src/lib/note-words";
import type { ChordType, ParsedRecording, RecordingKind } from "./types";

export const AUDIO_EXTENSIONS = new Set([".wav", ".m4a", ".aiff", ".aif", ".mp3", ".flac", ".ogg"]);

// Canonical chord types in display order: [type, displaySuffix, acceptedSuffixes].
const CHORD_TYPE_DEFS: readonly [ChordType, string, readonly string[]][] = [
  ["maj", "", ["", "maj"]],
  ["min", "m", ["min", "m"]],
  ["7", "7", ["7"]],
  ["5", "5", ["5"]],
  ["sus2", "sus2", ["sus2"]],
  ["sus4", "sus4", ["sus4"]],
  ["6", "6", ["6"]],
  ["m6", "m6", ["m6"]],
  ["maj7", "maj7", ["maj7"]],
  ["m7", "m7", ["m7"]],
  ["dim", "dim", ["dim"]],
  ["aug", "aug", ["aug"]],
  ["add9", "add9", ["add9"]],
  ["9", "9", ["9"]],
  ["m9", "m9", ["m9"]],
  ["maj9", "maj9", ["maj9"]],
  ["m7b5", "m7b5", ["m7b5"]],
  ["dim7", "dim7", ["dim7"]],
  ["mMaj7", "mMaj7", ["mMaj7"]],
  ["11", "11", ["11"]],
  ["13", "13", ["13"]],
];

export const CHORD_TYPES: readonly ChordType[] = CHORD_TYPE_DEFS.map(([t]) => t);
export const BASIC_CHORD_TYPES = new Set<ChordType>(["maj", "min", "7"]);

const CHORD_SUFFIX_MAP = new Map<string, ChordType>();
const CHORD_DISPLAY_SUFFIX = new Map<ChordType, string>();
const CHORD_PROBE_SUFFIXES = new Map<ChordType, readonly string[]>();

for (const [type, display, aliases] of CHORD_TYPE_DEFS) {
  CHORD_DISPLAY_SUFFIX.set(type, display);
  CHORD_PROBE_SUFFIXES.set(type, aliases);
  for (const alias of aliases) CHORD_SUFFIX_MAP.set(alias, type);
}

const LETTER_TO_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const ACCIDENTAL_OFFSET: Record<string, number> = {
  "#": 1,
  s: 1,
  "♯": 1,
  b: -1,
  "♭": -1,
};

function mod12(n: number): number {
  return ((n % 12) + 12) % 12;
}

export function formatNoteLabel(midi: number): string {
  return `${NOTE_NAMES[mod12(midi)]}${Math.floor(midi / 12) - 1}`;
}

export function formatChordLabel(
  rootPc: number,
  chordType: ChordType,
  bassPc?: number | null,
): string {
  const base = `${NOTE_NAMES[mod12(rootPc)]}${CHORD_DISPLAY_SUFFIX.get(chordType) ?? ""}`;
  return bassPc != null ? `${base}/${NOTE_NAMES[mod12(bassPc)]}` : base;
}

/**
 * Checks whether the current app parser can display a chord type on screen.
 * Probing parseChord picks up new chord types automatically once added.
 */
export function isChordTypeKnownByEngine(chordType: ChordType): boolean {
  const suffixes = CHORD_PROBE_SUFFIXES.get(chordType) ?? [];
  return suffixes.some((suffix) => parseChord(`C${suffix}`) !== null);
}

export function parsePitchClass(raw: string): number | null {
  if (raw.length < 1 || raw.length > 2) return null;
  const base = LETTER_TO_SEMITONE[raw[0]];
  if (base === undefined) return null;
  if (raw.length === 1) return base;
  const offset = ACCIDENTAL_OFFSET[raw[1]];
  return offset === undefined ? null : mod12(base + offset);
}

export function parseNoteName(raw: string): {
  midi: number;
  pitchClass: number;
  octave: number;
  key: string;
  label: string;
} | null {
  const match = /^([A-G])(#|s|♯|b|♭)?(-?\d+)$/.exec(raw);
  if (!match) return null;
  const midi =
    (Number(match[3]) + 1) * 12 +
    LETTER_TO_SEMITONE[match[1]] +
    (match[2] ? ACCIDENTAL_OFFSET[match[2]] : 0);
  if (!Number.isInteger(midi) || midi < 0 || midi > 127) return null;
  return {
    midi,
    pitchClass: mod12(midi),
    octave: Math.floor(midi / 12) - 1,
    key: `midi:${midi}`,
    label: formatNoteLabel(midi),
  };
}

/**
 * Parses a chord name with optional bass note separated by "-" or "/".
 * Checks the bare suffix before an accidental so "Fsus4" is F sus4 and
 * "Fssus4" is F sharp sus4.
 */
export function parseChordName(raw: string): {
  rootPc: number;
  chordType: ChordType;
  bassPc: number | null;
  bassName: string | null;
  key: string;
  label: string;
} | null {
  const parts = raw.split(/[-/]/);
  if (parts.length > 2 || parts[0].length === 0) return null;

  let bassPc: number | null = null;
  let bassName: string | null = null;
  if (parts.length === 2) {
    bassPc = parsePitchClass(parts[1]);
    if (bassPc === null) return null;
    bassName = NOTE_NAMES[bassPc];
  }

  const body = parts[0];
  const base = LETTER_TO_SEMITONE[body[0]];
  if (base === undefined) return null;

  const rest = body.slice(1);
  let offset = 0;
  let chordType = CHORD_SUFFIX_MAP.get(rest);

  if (chordType === undefined && rest.length >= 1) {
    const acc = ACCIDENTAL_OFFSET[rest[0]];
    if (acc !== undefined) {
      const candidate = CHORD_SUFFIX_MAP.get(rest.slice(1));
      if (candidate !== undefined) {
        offset = acc;
        chordType = candidate;
      }
    }
  }
  if (chordType === undefined) return null;

  const rootPc = mod12(base + offset);
  return {
    rootPc,
    chordType,
    bassPc,
    bassName,
    key: `chord:${rootPc}:${chordType}`,
    label: formatChordLabel(rootPc, chordType, bassPc),
  };
}

export type ParseResult = { ok: true; value: ParsedRecording } | { ok: false; reason: string };

/**
 * Parses a recording filename of the form kind_name_instrument_device_take
 * or the older four part form kind_name_device_take without an instrument.
 */
export function parseFilename(filename: string): ParseResult {
  const base = path.basename(filename);
  const ext = path.extname(base);
  const parts = (ext ? base.slice(0, -ext.length) : base).split("_");

  if (parts.length !== 4 && parts.length !== 5) {
    return {
      ok: false,
      reason:
        "expected 5 underscore parts (kind_name_instrument_device_take) or 4 without instrument",
    };
  }
  if (parts.some((p) => p.length === 0)) {
    return { ok: false, reason: "empty part between underscores" };
  }

  const rawKind = parts[0].toLowerCase();
  if (rawKind !== "note" && rawKind !== "chord" && rawKind !== "none") {
    return { ok: false, reason: `unknown kind "${parts[0]}" (use note, chord or none)` };
  }
  const kind: RecordingKind = rawKind;
  const rawName = parts[1];
  const instrument = parts.length === 5 ? parts[2].toLowerCase() : "unknown";
  const device = (parts.length === 5 ? parts[3] : parts[2]).toLowerCase();
  const take = parts.length === 5 ? parts[4] : parts[3];

  // Requiring numeric takes keeps a missing take from masquerading as the 4 part form.
  if (!/^\d+$/.test(take)) {
    return { ok: false, reason: `take "${take}" must be digits (for example 01)` };
  }

  const meta = { file: filename, rawName, instrument, device, take };
  if (kind === "none") {
    return { ok: true, value: { ...meta, kind: "none", key: null, label: rawName } };
  }
  if (kind === "note") {
    const parsed = parseNoteName(rawName);
    if (!parsed) {
      return { ok: false, reason: `could not parse note "${rawName}" (example: E2, Fs3, Bb4)` };
    }
    return { ok: true, value: { ...meta, kind: "note", ...parsed } };
  }
  if (rawName.includes("/")) {
    return { ok: false, reason: 'use "-" for bass note in filenames instead of "/"' };
  }
  const parsed = parseChordName(rawName);
  if (!parsed) return { ok: false, reason: `could not parse chord "${rawName}"` };
  return { ok: true, value: { ...meta, kind: "chord", ...parsed } };
}
