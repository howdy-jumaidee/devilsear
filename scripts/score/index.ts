import fs from "node:fs";
import path from "node:path";
import { collectAudioFiles, parseCliArgs, scoreFilePath, USAGE } from "./cli-args";
import { decodeAudioFile, MissingFfmpegError, TARGET_SAMPLE_RATE } from "./decode";
import { parseFilename } from "./filename";
import { getEngineFftSize, replaySamples } from "./replay";
import { formatReport } from "./report";
import { compareReports, summarizeScores } from "./summary";
import type { FileScore, ParsedRecording, ScoreMode, ScoreReport, UnparsedFile } from "./types";
import { combineNoneScores, scoreReplay } from "./verdict";

async function scoreOneFile(
  folder: string,
  parsed: ParsedRecording,
  modeOverride: ScoreMode | null,
  fftSize: number,
): Promise<FileScore> {
  const samples = await decodeAudioFile(path.join(folder, parsed.file));

  if (parsed.kind === "note") {
    const replay = replaySamples(samples, TARGET_SAMPLE_RATE, "note", parsed.midi, fftSize);
    return scoreReplay(parsed, replay);
  }
  if (parsed.kind === "chord") {
    const replay = replaySamples(samples, TARGET_SAMPLE_RATE, "chord", undefined, fftSize);
    return scoreReplay(parsed, replay);
  }
  if (modeOverride !== null) {
    const replay = replaySamples(samples, TARGET_SAMPLE_RATE, modeOverride, undefined, fftSize);
    return scoreReplay(parsed, replay);
  }

  const noteReplay = replaySamples(samples, TARGET_SAMPLE_RATE, "note", undefined, fftSize);
  const chordReplay = replaySamples(samples, TARGET_SAMPLE_RATE, "chord", undefined, fftSize);
  return combineNoneScores(scoreReplay(parsed, noteReplay), scoreReplay(parsed, chordReplay));
}

export async function runCli(
  argv: string[],
  io: { stdout: (s: string) => void; stderr: (s: string) => void } = {
    stdout: (s) => console.log(s),
    stderr: (s) => console.error(s),
  },
): Promise<number> {
  const parsedArgs = parseCliArgs(argv);
  if (!parsedArgs.ok) {
    io.stderr(`${parsedArgs.error}\n\n${USAGE}`);
    return 1;
  }

  const opts = parsedArgs.value;
  if (opts.help) {
    io.stdout(USAGE);
    return 0;
  }

  if (!fs.existsSync(opts.folder) || !fs.statSync(opts.folder).isDirectory()) {
    io.stderr(
      `Folder "${opts.folder}" was not found. Put recordings in recordings/ (see recordings/README.md) or pass a folder path.`,
    );
    return 1;
  }

  let baseline: ScoreReport | null = null;
  if (opts.compare) {
    const comparePath = scoreFilePath(opts.folder, opts.compare);
    if (!fs.existsSync(comparePath)) {
      io.stderr(
        `Saved score "${opts.compare}" was not found at ${comparePath}. Run with --save ${opts.compare} first.`,
      );
      return 1;
    }
    try {
      baseline = JSON.parse(fs.readFileSync(comparePath, "utf8")) as ScoreReport;
    } catch (err) {
      io.stderr(`Could not read saved score ${comparePath}: ${(err as Error).message}`);
      return 1;
    }
  }

  const audioFiles = collectAudioFiles(opts.folder);
  if (audioFiles.length === 0) {
    io.stderr(
      `No audio recordings found in "${opts.folder}". Add wav, m4a, aiff, mp3, flac or ogg files (see recordings/README.md) and run again.`,
    );
    return 1;
  }

  const parsed: ParsedRecording[] = [];
  const unparsed: UnparsedFile[] = [];

  for (const file of audioFiles) {
    const res = parseFilename(file);
    if (res.ok) {
      if (opts.mode === null || res.value.kind === opts.mode || res.value.kind === "none") {
        parsed.push(res.value);
      }
    } else {
      unparsed.push({ file, reason: res.reason });
    }
  }

  if (parsed.length === 0) {
    const hint = opts.mode
      ? `No ${opts.mode} or none recordings matched in "${opts.folder}".`
      : `None of the audio files in "${opts.folder}" matched the naming rule (kind_name_instrument_device_take).`;
    io.stderr(hint);
    for (const u of unparsed) io.stderr(`  ${u.file}: ${u.reason}`);
    return 1;
  }

  const fftSize = getEngineFftSize();
  const scores: FileScore[] = [];

  for (const item of parsed) {
    try {
      scores.push(await scoreOneFile(opts.folder, item, opts.mode, fftSize));
    } catch (err) {
      if (err instanceof MissingFfmpegError) {
        io.stderr(err.message);
        return 1;
      }
      io.stderr(`Error decoding ${item.file}: ${(err as Error).message}`);
      return 1;
    }
  }

  const report: ScoreReport = {
    version: 1,
    timestamp: new Date().toISOString(),
    folder: opts.folder,
    mode: opts.mode ?? "auto",
    sampleRate: TARGET_SAMPLE_RATE,
    fftSize,
    files: scores,
    unparsed,
    summary: summarizeScores(scores),
  };

  if (opts.save) {
    const outPath = scoreFilePath(opts.folder, opts.save);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  }

  const comparison =
    opts.compare && baseline ? compareReports(opts.compare, baseline, report) : undefined;

  if (opts.json) {
    const payload = comparison ? { ...report, comparison } : report;
    io.stdout(JSON.stringify(payload, null, 2));
  } else {
    io.stdout(formatReport(report, comparison));
  }

  return 0;
}

if (import.meta.main) {
  const code = await runCli(process.argv.slice(2));
  process.exit(code);
}
