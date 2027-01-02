import { autoCorrelate } from "./audio-engine";
import { CHORD_FEATURE_COUNT, chordFeatures } from "./chord-features";
import { CHORD_SCORE_COUNT, scoreChords } from "./chord-model";
import { A4_DEFAULT } from "./concert-pitch";

/** The heavy part of listening for one moment of sound: numbers in, numbers out. */
export type HearJob =
  | { want: "pitch"; samples: Float32Array; sampleRate: number }
  | { want: "chord"; spectrum: Float32Array; sampleRate: number; fftSize: number; a4: number };

export type Heard = {
  pitch: { freq: number; clarity: number } | null;
  /** Raw chord scores, or null when there was nothing to score. */
  scores: Float32Array | null;
};

const features = new Float32Array(CHORD_FEATURE_COUNT);

export function hear(job: HearJob): Heard {
  if (job.want === "pitch") {
    return { pitch: autoCorrelate(job.samples, job.sampleRate), scores: null };
  }
  // chordFeatures works out each bin's frequency as k * sampleRate / fftSize and
  // names it in A440. Scaling the sample rate by 440 / a4 scales every bin, so a
  // chord played at a different concert pitch still lands on the right pitch
  // classes. The engine and its own sample rate are untouched.
  const rate = (job.sampleRate * A4_DEFAULT) / job.a4;
  if (!chordFeatures(job.spectrum, rate, job.fftSize, features)) {
    return { pitch: null, scores: null };
  }
  const scores = new Float32Array(CHORD_SCORE_COUNT);
  scoreChords(features, scores);
  return { pitch: null, scores };
}
