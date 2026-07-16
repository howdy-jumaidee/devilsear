// Shared audio engine: single mic stream, single AudioContext + AnalyserNode.
// Autocorrelation for pitch, chroma vector for chord.

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function freqToNote(freq: number): { name: string; octave: number; midi: number; cents: number } {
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

// Autocorrelation (ACF2+ style) with explicit octave-doubling guard —
// reliable for low guitar strings (E2 ~ 82 Hz).
// Performance: downsamples by 4x and bounds lag search to the 40–2000 Hz
// range, cutting the naive O(N²) work by roughly an order of magnitude
// per axis without changing detection behavior.
export function autoCorrelate(buf: Float32Array, sampleRate: number): number {
  const SIZE = buf.length;
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / SIZE);
  if (rms < 0.008) return -1; // volume gate

  // Downsample by 4 with a boxcar average as a cheap anti-alias low-pass.
  // Guitar/voice pitch tops out ~2 kHz, well under the new Nyquist (~5.5 kHz).
  const DS = 4;
  const dsRate = sampleRate / DS;
  const dsLen = Math.floor(SIZE / DS);
  const ds = new Float32Array(dsLen);
  for (let i = 0; i < dsLen; i++) {
    const base = i * DS;
    ds[i] = (buf[base] + buf[base + 1] + buf[base + 2] + buf[base + 3]) * 0.25;
  }

  // Trim silence at ends (in downsampled domain)
  const thres = 0.2;
  let r1 = 0, r2 = dsLen - 1;
  for (let i = 0; i < dsLen / 2; i++) if (Math.abs(ds[i]) < thres) { r1 = i; break; }
  for (let i = 1; i < dsLen / 2; i++) if (Math.abs(ds[dsLen - i]) < thres) { r2 = dsLen - i; break; }
  const trimmed = ds.subarray(r1, r2);
  const N = trimmed.length;
  if (N < 4) return -1;

  // Bound the lag search to the 40–2000 Hz range we actually care about.
  const minLag = Math.max(2, Math.floor(dsRate / 2000));
  const maxLag = Math.min(N - 2, Math.ceil(dsRate / 40));
  if (maxLag <= minLag) return -1;

  const c = new Float32Array(maxLag + 2);
  for (let i = minLag; i <= maxLag + 1 && i < N; i++) {
    let sum = 0;
    const limit = N - i;
    for (let j = 0; j < limit; j++) sum += trimmed[j] * trimmed[j + i];
    c[i] = sum;
  }

  // Skip past the initial descending region (starting at minLag)
  let d = minLag;
  while (d < maxLag && c[d] > c[d + 1]) d++;

  let maxval = -1, maxpos = -1;
  for (let i = d; i <= maxLag; i++) {
    if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
  }
  if (maxpos <= 0) return -1;
  let T0 = maxpos;

  // Octave-doubling guard, bounded to our lag window.
  const T2 = T0 * 2;
  if (T2 <= maxLag) {
    let localMax = -1;
    let localPos = -1;
    const lo = Math.max(d, Math.floor(T2 * 0.97));
    const hi = Math.min(maxLag, Math.ceil(T2 * 1.03));
    for (let i = lo; i <= hi; i++) {
      if (c[i] > localMax) { localMax = c[i]; localPos = i; }
    }
    if (localPos > 0 && localMax > maxval * 0.85) {
      T0 = localPos;
      maxval = localMax;
    }
  }

  // Parabolic interpolation for sub-sample accuracy
  const x1 = c[T0 - 1] ?? c[T0], x2 = c[T0], x3 = c[T0 + 1] ?? c[T0];
  const a = (x1 + x3 - 2 * x2) / 2;
  const b = (x3 - x1) / 2;
  if (a) T0 = T0 - b / (2 * a);

  const freq = dsRate / T0;
  if (freq < 40 || freq > 2000) return -1;
  return freq;
}


// Chroma vector from FFT magnitude spectrum.
// Slightly weighted toward lower octaves so root notes carry more influence.
export function computeChroma(spectrum: Float32Array, sampleRate: number, fftSize: number): number[] {
  const chroma = new Array(12).fill(0);
  const minFreq = 55;   // A1
  const maxFreq = 2000;
  for (let k = 0; k < spectrum.length; k++) {
    const freq = (k * sampleRate) / fftSize;
    if (freq < minFreq || freq > maxFreq) continue;
    // dB -> linear magnitude (spectrum is float dB from getFloatFrequencyData)
    const mag = Math.pow(10, spectrum[k] / 20);
    if (!isFinite(mag) || mag < 1e-4) continue;
    const midiFloat = 69 + 12 * Math.log2(freq / 440);
    // Weight: E2 (midi 40) ~1.5 → E5 (midi 76) ~0.6; clamp
    const weight = Math.max(0.5, Math.min(1.6, 1.6 - (midiFloat - 40) / 36));
    const pc = ((Math.round(midiFloat) % 12) + 12) % 12;
    chroma[pc] += mag * weight;
  }
  const max = Math.max(...chroma);
  if (max > 0) for (let i = 0; i < 12; i++) chroma[i] /= max;
  return chroma;
}

// Chord templates — kept tight (maj / min / dom7) to avoid over-guessing.
const TEMPLATES: { name: string; intervals: number[] }[] = [
  { name: "maj", intervals: [0, 4, 7] },
  { name: "min", intervals: [0, 3, 7] },
  { name: "7",   intervals: [0, 4, 7, 10] },
];

function buildTemplate(intervals: number[], root: number): number[] {
  const v = new Array(12).fill(0);
  // Weight the root heaviest so Cmaj isn't confused with Am7.
  for (let i = 0; i < intervals.length; i++) {
    const interval = intervals[i];
    v[(root + interval) % 12] = i === 0 ? 1.4 : 1;
  }
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return v.map((x) => x / norm);
}

const ALL_TEMPLATES: { label: string; vec: number[] }[] = [];
for (let root = 0; root < 12; root++) {
  for (const t of TEMPLATES) {
    ALL_TEMPLATES.push({
      label: `${NOTE_NAMES[root]}${t.name === "maj" ? "" : t.name}`,
      vec: buildTemplate(t.intervals, root),
    });
  }
}

export function bestChord(chroma: number[]): { label: string; confidence: number } | null {
  const norm = Math.sqrt(chroma.reduce((s, x) => s + x * x, 0));
  if (norm < 0.01) return null;
  const c = chroma.map((x) => x / norm);
  let best = { label: "", score: -1 };
  let second = -1;
  for (const t of ALL_TEMPLATES) {
    let dot = 0;
    for (let i = 0; i < 12; i++) dot += c[i] * t.vec[i];
    if (dot > best.score) { second = best.score; best = { label: t.label, score: dot }; }
    else if (dot > second) { second = dot; }
  }
  // Confidence blends absolute match strength with margin over runner-up.
  const margin = best.score - second;
  const confidence = Math.max(0, Math.min(1, best.score * 0.6 + margin * 2.5));
  return { label: best.label, confidence };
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
  }

  stop() {
    this.source?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close();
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
