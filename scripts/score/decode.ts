import { spawn } from "node:child_process";
import path from "node:path";
import { AUDIO_EXTENSIONS } from "./filename";

export const TARGET_SAMPLE_RATE = 48000;

export function isSupportedAudioFile(filename: string): boolean {
  return AUDIO_EXTENSIONS.has(path.extname(filename).toLowerCase());
}

export class MissingFfmpegError extends Error {
  constructor() {
    super(
      'ffmpeg was not found on your PATH. Install ffmpeg (for example "brew install ffmpeg") and run again.',
    );
    this.name = "MissingFfmpegError";
  }
}

/**
 * Decodes any supported audio file to mono 32 bit float PCM at 48000 Hz
 * by spawning ffmpeg with an explicit argument array (never a shell string).
 */
export function decodeAudioFile(filePath: string): Promise<Float32Array> {
  const args = [
    "-v",
    "error",
    "-i",
    filePath,
    "-f",
    "f32le",
    "-acodec",
    "pcm_f32le",
    "-ac",
    "1",
    "-ar",
    String(TARGET_SAMPLE_RATE),
    "pipe:1",
  ];

  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    child.stdout.on("data", (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderrChunks.push(chunk));

    child.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") {
        reject(new MissingFfmpegError());
      } else {
        reject(new Error(`Failed to start ffmpeg for ${filePath}: ${err.message}`));
      }
    });

    child.on("close", (code) => {
      if (code !== 0) {
        const detail = Buffer.concat(stderrChunks).toString("utf8").trim();
        reject(
          new Error(`ffmpeg failed on ${filePath} (exit ${code}): ${detail || "unknown error"}`),
        );
        return;
      }

      const raw = Buffer.concat(stdoutChunks);
      const sampleCount = Math.floor(raw.byteLength / 4);
      // Copy into an aligned Float32Array so callers never hit byteOffset alignment issues.
      const out = new Float32Array(sampleCount);
      if (sampleCount > 0) {
        const view = new DataView(raw.buffer, raw.byteOffset, sampleCount * 4);
        for (let i = 0; i < sampleCount; i++) {
          out[i] = view.getFloat32(i * 4, true);
        }
      }
      resolve(out);
    });
  });
}
