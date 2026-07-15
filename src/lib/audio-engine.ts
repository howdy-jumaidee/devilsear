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

// Autocorrelation (ACF2+ / normalized) — reliable for low guitar strings.
export function autoCorrelate(buf: Float32Array, sampleRate: number): number {
  const SIZE = buf.length;
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / SIZE);
  if (rms < 0.008) return -1; // volume gate

  // Trim silence at ends
  const thres = 0.2;
  let r1 = 0, r2 = SIZE - 1;
  for (let i = 0; i < SIZE / 2; i++) if (Math.abs(buf[i]) < thres) { r1 = i; break; }
  for (let i = 1; i < SIZE / 2; i++) if (Math.abs(buf[SIZE - i]) < thres) { r2 = SIZE - i; break; }
  const trimmed = buf.subarray(r1, r2);
  const N = trimmed.length;
  if (N < 2) return -1;

  const c = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N - i; j++) c[i] += trimmed[j] * trimmed[j + i];
  }

  let d = 0;
  while (d < N - 1 && c[d] > c[d + 1]) d++;
  let maxval = -1, maxpos = -1;
  for (let i = d; i < N; i++) {
    if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
  }
  if (maxpos <= 0) return -1;
  let T0 = maxpos;

  // Parabolic interpolation
  const x1 = c[T0 - 1], x2 = c[T0], x3 = c[T0 + 1] ?? c[T0];
  const a = (x1 + x3 - 2 * x2) / 2;
  const b = (x3 - x1) / 2;
  if (a) T0 = T0 - b / (2 * a);

  const freq = sampleRate / T0;
  if (freq < 40 || freq > 2000) return -1;
  return freq;
}

// Chroma vector from FFT magnitude spectrum.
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
    const pc = ((Math.round(midiFloat) % 12) + 12) % 12;
    chroma[pc] += mag;
  }
  const max = Math.max(...chroma);
  if (max > 0) for (let i = 0; i < 12; i++) chroma[i] /= max;
  return chroma;
}

// Chord templates as 12-vectors (root at C = index 0).
const TEMPLATES: { name: string; intervals: number[] }[] = [
  { name: "maj",  intervals: [0, 4, 7] },
  { name: "min",  intervals: [0, 3, 7] },
  { name: "7",    intervals: [0, 4, 7, 10] },
  { name: "m7",   intervals: [0, 3, 7, 10] },
];

function buildTemplate(intervals: number[], root: number): number[] {
  const v = new Array(12).fill(0);
  for (const i of intervals) v[(root + i) % 12] = 1;
  // normalize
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
  const confidence = Math.max(0, Math.min(1, (best.score - second) * 2 + best.score * 0.4));
  return { label: best.label, confidence };
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  analyser: AnalyserNode | null = null;
  source: MediaStreamAudioSourceNode | null = null;
  stream: MediaStream | null = null;
  timeBuf: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(0));
  freqBuf: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(0));
  fftSize = 8192; // large enough for ~82 Hz (period ~537 samples at 44.1k)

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
