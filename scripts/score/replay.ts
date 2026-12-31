import { CHORD_CONFIDENCE_THRESHOLD } from "../../src/components/chord-card";
import {
  createListenerCore,
  WAKE_RMS,
  type AudioSource,
  type ChordReading,
  type HeldNote,
} from "../../src/hooks/use-listener";
import { AudioEngine, freqToNote, noteToFreq } from "../../src/lib/audio-engine";
import { parseChord } from "../../src/lib/note-words";
import { createAnalyserFft } from "./fft";
import { formatNoteLabel, parseChordName } from "./filename";
import type { DisplayEvent, ReplayResult, ScoreMode, ShownAnswer } from "./types";

const FPS = 60;
const FRAME_MS = 1000 / FPS;
// Match browser performance.now() being strictly positive; createListenerCore checks hold.startTs > 0.
const CLOCK_BASE_MS = 1000;
const ONSET_BLOCK_MS = 10;
const ONSET_RMS_THRESHOLD = 0.01;
const ONSET_CONSECUTIVE_BLOCKS = 4;
const WAKE_POLL_MS = 250;

export function getEngineFftSize(): number {
  return new AudioEngine().fftSize;
}

function blockRms(samples: Float32Array, start: number, length: number): number {
  let sum = 0;
  for (let i = 0; i < length; i++) {
    const s = samples[start + i];
    sum += s * s;
  }
  return Math.sqrt(sum / length);
}

/**
 * First 10 ms block whose RMS exceeds 0.01 and stays above 0.01 for the
 * next three blocks (40 ms total). Returns null if the recording never crosses.
 */
export function findSoundOnsetMs(samples: Float32Array, sampleRate: number): number | null {
  const blockLen = Math.round((sampleRate * ONSET_BLOCK_MS) / 1000);
  if (blockLen <= 0) return null;
  const totalBlocks = Math.floor(samples.length / blockLen);
  let streak = 0;
  for (let b = 0; b < totalBlocks; b++) {
    if (blockRms(samples, b * blockLen, blockLen) > ONSET_RMS_THRESHOLD) {
      streak++;
      if (streak === ONSET_CONSECUTIVE_BLOCKS) {
        return (b - ONSET_CONSECUTIVE_BLOCKS + 1) * ONSET_BLOCK_MS;
      }
    } else {
      streak = 0;
    }
  }
  return null;
}

export type SampleSourceHandle = {
  source: AudioSource;
  setTimeMs: (timeMs: number) => void;
};

/**
 * AudioSource over decoded mono samples. At time t, getTimeDomain returns the
 * latest fftSize samples (zeros before t = 0) and getFrequencyData computes
 * the Web Audio AnalyserNode dB spectrum with smoothing 0.
 */
export function createSampleSource(
  samples: Float32Array,
  sampleRate: number,
  fftSize: number = getEngineFftSize(),
): SampleSourceHandle {
  const analyser = createAnalyserFft(fftSize);
  const timeBuf = new Float32Array(fftSize);
  const freqBuf = new Float32Array(analyser.frequencyBinCount);
  let endSample = 0;
  let timeDirty = true;
  let freqDirty = true;

  const fillTimeDomain = (): Float32Array => {
    if (!timeDirty) return timeBuf;
    const startSample = endSample - fftSize;
    timeBuf.fill(0);
    const copyStart = Math.max(0, startSample);
    const copyEnd = Math.min(samples.length, endSample);
    if (copyEnd > copyStart) {
      const dstOffset = copyStart - startSample;
      timeBuf.set(samples.subarray(copyStart, copyEnd), dstOffset);
    }
    timeDirty = false;
    return timeBuf;
  };

  const source: AudioSource = {
    sampleRate,
    fftSize,
    getTimeDomain: () => fillTimeDomain(),
    getFrequencyData: () => {
      if (!freqDirty) return freqBuf;
      analyser.computeFrequencyDb(fillTimeDomain(), freqBuf);
      freqDirty = false;
      return freqBuf;
    },
  };

  const setTimeMs = (timeMs: number) => {
    endSample = Math.round((timeMs / 1000) * sampleRate);
    timeDirty = true;
    freqDirty = true;
  };

  return { source, setTimeMs };
}

function chordReadingToShown(chord: ChordReading | null): ShownAnswer | null {
  if (!chord || chord.confidence < CHORD_CONFIDENCE_THRESHOLD) return null;
  if (parseChord(chord.label) == null) return null;
  const parsed = parseChordName(chord.label);
  if (!parsed) return null;
  const also = chord.also.flatMap((name) => parseChordName(name)?.key ?? []);
  return { key: parsed.key, label: parsed.label, also, bass: chord.bass };
}

function heldNoteToShown(held: HeldNote | null): ShownAnswer | null {
  if (!held) return null;
  return {
    key: `midi:${held.midi}`,
    label: formatNoteLabel(held.midi),
    midi: held.midi,
  };
}

/**
 * Replays decoded samples through createListenerCore at 60 fps using a fake
 * clock and records every change of what the screen would show.
 */
export function replaySamples(
  samples: Float32Array,
  sampleRate: number,
  mode: ScoreMode,
  expectedMidi?: number,
  fftSize: number = getEngineFftSize(),
): ReplayResult {
  const durationMs = (samples.length / sampleRate) * 1000;
  const onsetMs = findSoundOnsetMs(samples, sampleRate);
  const evalStartMs = onsetMs ?? 0;

  const events: DisplayEvent[] = [];
  const centsSamples: number[] = [];
  let currentTimeMs = 0;
  let currentShown: ShownAnswer | null = null;
  let paused = false;
  let nextWakeCheckMs = 0;

  // The note after the slash can change while the name stays. The answer keeps
  // the one that was on screen the longest.
  let bassNow: string | null = null;
  let bassSinceMs = 0;
  let bassTimes = new Map<string | null, number>();
  const closeBass = () => {
    const shownFor = (bassTimes.get(bassNow) ?? 0) + currentTimeMs - bassSinceMs;
    bassTimes.set(bassNow, shownFor);
    bassSinceMs = currentTimeMs;
    if (currentShown?.bass === undefined) return;
    currentShown.bass = [...bassTimes].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  };

  const recordShown = (next: ShownAnswer | null) => {
    const prevKey = currentShown?.key ?? null;
    const nextKey = next?.key ?? null;
    closeBass();
    bassNow = next?.bass ?? null;
    if (prevKey === nextKey) return;
    bassTimes = new Map();
    currentShown = next;
    events.push({ timeMs: currentTimeMs, shown: next });
  };

  const core = createListenerCore(
    mode,
    (held) => {
      if (mode === "note") recordShown(heldNoteToShown(held));
    },
    (chord) => {
      if (mode === "chord") recordShown(chordReadingToShown(chord));
    },
    () => {
      paused = true;
      nextWakeCheckMs = currentTimeMs + WAKE_POLL_MS;
    },
  );

  const { source, setTimeMs } = createSampleSource(samples, sampleRate, fftSize);
  core.resume(CLOCK_BASE_MS);

  for (let frame = 0; ; frame++) {
    const t = frame * FRAME_MS;
    if (t > durationMs) break;
    currentTimeMs = t;
    setTimeMs(t);

    if (paused) {
      if (t >= nextWakeCheckMs) {
        nextWakeCheckMs = t + WAKE_POLL_MS;
        const buf = source.getTimeDomain();
        if (buf && blockRms(buf, 0, buf.length) > WAKE_RMS) {
          paused = false;
          core.resume(CLOCK_BASE_MS + t, true);
        }
      }
      continue;
    }

    core.step(source, mode, CLOCK_BASE_MS + t);

    if (mode === "note" && expectedMidi != null && t >= evalStartMs) {
      const pitch = core.pitchStore.get();
      if (pitch > 0 && freqToNote(pitch).midi === expectedMidi) {
        const cents = Math.abs(1200 * Math.log2(pitch / noteToFreq(expectedMidi)));
        centsSamples.push(cents);
      }
    }
  }

  closeBass();
  return { events, onsetMs, durationMs, centsSamples };
}
