import fs from "node:fs";
import path from "node:path";
import { isSupportedAudioFile } from "./decode";
import type { ScoreMode } from "./types";

export type CliOptions = {
  folder: string;
  save: string | null;
  compare: string | null;
  mode: ScoreMode | null;
  json: boolean;
  help: boolean;
};

export const USAGE = [
  "Usage: bun run score [folder] [options]",
  "",
  "Replays audio recordings through the app listener and scores what the screen shows.",
  "Default folder: recordings",
  "",
  "Options:",
  "  --save NAME         Save JSON results to <folder>/scores/NAME.json",
  "  --compare NAME      Compare results against <folder>/scores/NAME.json",
  "  --mode note|chord   Score only one mode (notes and none, or chords and none)",
  "  --json              Print machine readable JSON",
  "  --help              Show this message",
].join("\n");

function isSafeScoreName(name: string): boolean {
  return name.length > 0 && /^[a-zA-Z0-9._-]+$/.test(name) && !name.includes("..");
}

export function parseCliArgs(
  argv: string[],
): { ok: true; value: CliOptions } | { ok: false; error: string } {
  let folder: string | null = null;
  let save: string | null = null;
  let compare: string | null = null;
  let mode: ScoreMode | null = null;
  let json = false;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--json") {
      json = true;
    } else if (arg === "--save") {
      const val = argv[++i];
      if (!val || !isSafeScoreName(val)) {
        return { ok: false, error: "--save requires a name (letters, digits, dots, underscores)." };
      }
      save = val;
    } else if (arg === "--compare") {
      const val = argv[++i];
      if (!val || !isSafeScoreName(val)) {
        return { ok: false, error: "--compare requires a saved score name." };
      }
      compare = val;
    } else if (arg === "--mode") {
      const val = argv[++i];
      if (val !== "note" && val !== "chord") {
        return { ok: false, error: '--mode must be "note" or "chord".' };
      }
      mode = val;
    } else if (arg.startsWith("-")) {
      return { ok: false, error: `Unknown option "${arg}".` };
    } else if (folder === null) {
      folder = arg;
    } else {
      return { ok: false, error: `Unexpected extra argument "${arg}".` };
    }
  }

  return {
    ok: true,
    value: { folder: folder ?? "recordings", save, compare, mode, json, help },
  };
}

export function scoreFilePath(folder: string, name: string): string {
  const filename = name.endsWith(".json") ? name : `${name}.json`;
  return path.join(folder, "scores", filename);
}

/**
 * Walks folder recursively for supported audio files, skipping hidden entries
 * and the saved scores subdirectory.
 */
export function collectAudioFiles(folder: string, sub = ""): string[] {
  const dir = sub ? path.join(folder, sub) : folder;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    if (entry.isDirectory()) {
      if (sub === "" && entry.name === "scores") continue;
      files.push(...collectAudioFiles(folder, sub ? path.join(sub, entry.name) : entry.name));
    } else if (entry.isFile() && isSupportedAudioFile(entry.name)) {
      files.push(sub ? path.join(sub, entry.name) : entry.name);
    }
  }
  return files.sort();
}
