// Shared audio engine: single mic stream, single AudioContext + AnalyserNode.
// Pitch is worked out here. Chords are in chord-features.ts and chord-model.ts.

import { fft } from "./fft";

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function freqToNote(freq: number): {
  name: string;
  octave: number;
  midi: number;
  cents: number;
} {
  const midiFloat = 69 + 12 * Math.log2(freq / 440);
  const midi = Math.round(midiFloat);
  const cents = Math.round((midiFloat - midi) * 100);
  const name = NOTE_NAMES[(midi + 1200) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return { name, octave, midi, cents };
}

export function noteToFreq(midi: number) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Minimum NSDF peak height (clarity) for a pitch reading to be trusted by
// callers. Low strings fit fewer periods in the analysis window, so their
// clarity is inherently lower (a fast-decaying low E measures ~0.77–0.89),
// while broadband noise sits at ~0.05. 0.7 keeps every legitimate string —
// including a fast-decaying low E — while still rejecting noise by ~10×.
export const CLARITY_MIN = 0.7;

// The whole piano, A0 (27.5 Hz) to C8 (4186 Hz), with a little room for a flat
// or sharp instrument at either end.
const PITCH_MIN_HZ = 26;
const PITCH_MAX_HZ = 4500;
// Quieter than this is treated as silence. Noise is kept out by clarity, not by
// volume, so the gate can sit low enough for soft playing a metre away.
const PITCH_RMS_MIN = 0.004;
// 4096 samples (85 to 93 ms) answer fast and hold enough periods down to about
// 60 Hz. Lower notes need the whole 8192 sample buffer.
const SHORT_WINDOW = 4096;
const LONG_WINDOW = 8192;
const LOW_NOTE_HZ = 62;
// Mains hum (50 or 60 Hz) is as clear as a note, so low notes must be louder.
const LOW_NOTE_RMS_MIN = 0.006;

type Workspace = { re: Float64Array; im: Float64Array; nsdf: Float64Array };
const workspaces = new Map<number, Workspace>();

const NO_PITCH = { freq: -1, clarity: 0 };

// The Normalized Square Difference Function of the McLeod Pitch Method over
// the newest `size` samples: NSDF(t) = 2 * sum(x[j] x[j+t]) / sum(x[j]^2 + x[j+t]^2).
// The products come from one FFT forth and one back instead of a double loop,
// which keeps the whole piano range affordable on every frame.
function pitchIn(recent: Float32Array, size: number, sampleRate: number, lowestHz: number) {
  let w = workspaces.get(size);
  if (!w) {
    w = {
      re: new Float64Array(size * 2),
      im: new Float64Array(size * 2),
      nsdf: new Float64Array(size),
    };
    workspaces.set(size, w);
  }
  const { re, im, nsdf } = w;
  const start = recent.length - size;
  re.fill(0);
  im.fill(0);
  let energy = 0;
  for (let i = 0; i < size; i++) {
    const v = recent[start + i];
    re[i] = v;
    energy += v * v;
  }
  if (Math.sqrt(energy / size) < PITCH_RMS_MIN) return NO_PITCH;

  fft(re, im);
  for (let i = 0; i < re.length; i++) {
    re[i] = re[i] * re[i] + im[i] * im[i];
    im[i] = 0;
  }
  // The power spectrum is real and even, so a forward FFT is also the inverse
  // one, apart from the scale.
  fft(re, im);

  const maxLag = Math.min(size - 2, Math.ceil(sampleRate / lowestHz));
  let m = 2 * energy;
  for (let tau = 0; tau <= maxLag + 1; tau++) {
    nsdf[tau] = m > 0 ? (2 * re[tau]) / re.length / m : 0;
    const head = recent[start + tau];
    const tail = recent[start + size - 1 - tau];
    m -= head * head + tail * tail;
  }

  // Key maxima: the highest point of each positive stretch, after the first
  // one, which belongs to lag zero. The first maximum within 0.9 of the highest
  // is the period. A later one would be an octave too low.
  const maxima: number[] = [];
  let highest = 0;
  let tau = 1;
  while (tau < maxLag && nsdf[tau] > 0) tau++;
  while (tau < maxLag) {
    while (tau < maxLag && nsdf[tau] <= 0) tau++;
    let peak = -1;
    while (tau < maxLag && nsdf[tau] > 0) {
      if (peak < 0 || nsdf[tau] > nsdf[peak]) peak = tau;
      tau++;
    }
    // A stretch cut off by the end of the range has no top to measure.
    if (peak > 0 && nsdf[peak + 1] < nsdf[peak]) {
      maxima.push(peak);
      highest = Math.max(highest, peakHeight(nsdf, peak));
    }
  }
  const chosen = maxima.find((t) => peakHeight(nsdf, t) >= 0.9 * highest);
  if (chosen === undefined) return NO_PITCH;

  let period = refineLag(nsdf, chosen);
  // A high note has few samples per period, so one period is a coarse ruler.
  // Measure over several and divide.
  for (let n = 2; period < 100 && n <= 16; n *= 2) {
    const guess = Math.round(period * n);
    if (guess + 2 > maxLag) break;
    let peak = guess;
    for (let t = guess - 2; t <= guess + 2; t++) if (nsdf[t] > nsdf[peak]) peak = t;
    if (Math.abs(peak - guess) === 2 || nsdf[peak] < 0.8 * nsdf[chosen]) break;
    period = refineLag(nsdf, peak) / n;
  }

  const clarity = Math.max(0, Math.min(1, peakHeight(nsdf, chosen)));
  const freq = sampleRate / period;
  if (freq < lowestHz || freq > PITCH_MAX_HZ) return { freq: -1, clarity };
  return { freq, clarity };
}

// Parabola through a peak and its neighbours, for a lag between samples.
function refineLag(nsdf: Float64Array, peak: number): number {
  const a = nsdf[peak - 1];
  const b = nsdf[peak];
  const c = nsdf[peak + 1];
  const bend = a - 2 * b + c;
  return bend < 0 ? peak + (0.5 * (a - c)) / bend : peak;
}

// Height of that parabola. High notes have so few samples per period that the
// samples themselves can miss the top by a lot, and look an octave too low.
function peakHeight(nsdf: Float64Array, peak: number): number {
  const a = nsdf[peak - 1];
  const b = nsdf[peak];
  const c = nsdf[peak + 1];
  const bend = a - 2 * b + c;
  return bend < 0 ? b - (0.125 * (a - c) * (a - c)) / bend : b;
}

function rmsOfNewest(buf: Float32Array, size: number): number {
  let sum = 0;
  for (let i = buf.length - size; i < buf.length; i++) sum += buf[i] * buf[i];
  return Math.sqrt(sum / size);
}

// Pitch of the newest sound in the buffer, from A0 to C8, with the McLeod Pitch
// Method. Returns { freq, clarity }: clarity is the height of the chosen peak,
// 0 to 1, and freq is -1 when there is no pitch.
export function autoCorrelate(
  recent: Float32Array,
  sampleRate: number,
): { freq: number; clarity: number } {
  const short = pitchIn(recent, Math.min(recent.length, SHORT_WINDOW), sampleRate, 40);
  if (recent.length < LONG_WINDOW) return short;
  if (short.freq > 2 * LOW_NOTE_HZ && short.clarity >= CLARITY_MIN) return short;
  if (rmsOfNewest(recent, SHORT_WINDOW) < LOW_NOTE_RMS_MIN) {
    return short.freq > 0 && short.freq < LOW_NOTE_HZ
      ? { freq: -1, clarity: short.clarity }
      : short;
  }

  // Either a low note or no note. Only a low one may come from the long window:
  // for anything higher it would bring back sound that has already changed.
  const long = pitchIn(recent, LONG_WINDOW, sampleRate, PITCH_MIN_HZ);
  const isLow = long.freq > 0 && long.freq < LOW_NOTE_HZ && long.clarity >= CLARITY_MIN;
  return isLow && (short.clarity < CLARITY_MIN || long.clarity > short.clarity) ? long : short;
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  analyser: AnalyserNode | null = null;
  source: MediaStreamAudioSourceNode | null = null;
  stream: MediaStream | null = null;
  timeBuf: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(0));
  freqBuf: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(0));
  // 8192 samples ≈ 186 ms at 44.1 kHz — enough resolution for low E (~82 Hz).
  fftSize = 8192;

  async start() {
    if (this.ctx) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    this.stream = stream;
    const AC: typeof AudioContext =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = this.fftSize;
    this.analyser.smoothingTimeConstant = 0.0;
    this.timeBuf = new Float32Array(this.analyser.fftSize);
    this.freqBuf = new Float32Array(this.analyser.frequencyBinCount);
    this.source = this.ctx.createMediaStreamSource(stream);
    this.source.connect(this.analyser);
    // iOS Safari (and any browser that hands back a suspended context) will
    // return silence from getFloatTimeDomainData until resume() runs.
    try {
      await this.ctx.resume();
    } catch {
      // ignore — start() should still succeed even if resume rejects.
    }
  }

  stop() {
    this.source?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    try {
      this.ctx?.close();
    } catch {
      // Closing an already-closed context throws — safe to ignore.
    }
    this.ctx = null;
    this.analyser = null;
    this.source = null;
    this.stream = null;
  }

  getTimeDomain(): Float32Array | null {
    if (!this.analyser) return null;
    this.analyser.getFloatTimeDomainData(this.timeBuf);
    return this.timeBuf;
  }

  getFrequencyData(): Float32Array | null {
    if (!this.analyser) return null;
    this.analyser.getFloatFrequencyData(this.freqBuf);
    return this.freqBuf;
  }

  get sampleRate() {
    return this.ctx?.sampleRate ?? 44100;
  }
}
