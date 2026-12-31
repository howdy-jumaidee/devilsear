// Shared audio engine: single mic stream, single AudioContext + AnalyserNode.
// Autocorrelation for pitch, chroma vector for chord.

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

// Pitch detection via the McLeod Pitch Method (Normalized Square
// Difference Function). Runs at the full sample rate for maximum cents
// resolution on the low strings (E2 ~82 Hz, A2 ~110 Hz), and picks the
// first NSDF key maximum above 0.9 × highest to avoid the classic
// octave-doubling error that plagues plain autocorrelation.
// Returns { freq, clarity } where clarity is the NSDF peak height (0..1).
export function autoCorrelate(
  recent: Float32Array,
  sampleRate: number,
): { freq: number; clarity: number } {
  // Use 4096 samples of the 8192 buffer: ~93 ms at 44.1 kHz, still ~7.5
  // periods of low E, and keeps the O(W·τ) work under budget. The newest ones
  // are at the end. Reading from the start answered 85 to 93 ms late.
  const SIZE = Math.min(recent.length, 4096);
  const buf = recent.subarray(recent.length - SIZE);

  // Volume gate (raised slightly to reject room hum / hiss).
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / SIZE);
  if (rms < 0.01) return { freq: -1, clarity: 0 };

  // Lag bounds for 40–2000 Hz.
  const minLag = Math.max(2, Math.floor(sampleRate / 2000));
  const maxLag = Math.min(SIZE - 2, Math.ceil(sampleRate / 40));
  if (maxLag <= minLag) return { freq: -1, clarity: 0 };

  // NSDF(τ) = 2·Σ x[j]·x[j+τ] / Σ (x[j]² + x[j+τ]²)
  const nsdf = new Float32Array(maxLag + 2);
  for (let tau = minLag; tau <= maxLag; tau++) {
    let acf = 0;
    let m = 0;
    const N = SIZE - tau;
    for (let j = 0; j < N; j++) {
      const a = buf[j];
      const b = buf[j + tau];
      acf += a * b;
      m += a * a + b * b;
    }
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }

  // Key maxima: highest sample within each positive region of NSDF
  // (bounded by positive-going zero crossings).
  const maxima: number[] = [];
  let tau = minLag;
  // Skip the initial descending region (NSDF starts near 1 at low τ).
  while (tau < maxLag && nsdf[tau] > 0) tau++;
  while (tau < maxLag) {
    while (tau < maxLag && nsdf[tau] <= 0) tau++;
    let peakTau = -1;
    let peakVal = -Infinity;
    while (tau < maxLag && nsdf[tau] > 0) {
      if (nsdf[tau] > peakVal) {
        peakVal = nsdf[tau];
        peakTau = tau;
      }
      tau++;
    }
    if (peakTau > 0) maxima.push(peakTau);
  }
  if (maxima.length === 0) return { freq: -1, clarity: 0 };

  // Pick the first key maximum ≥ 0.9 × highest — the MPM octave-robust choice.
  let highest = 0;
  for (const t of maxima) if (nsdf[t] > highest) highest = nsdf[t];
  const threshold = 0.9 * highest;
  let chosen = maxima[0];
  for (const t of maxima) {
    if (nsdf[t] >= threshold) {
      chosen = t;
      break;
    }
  }

  // Parabolic interpolation around the chosen peak.
  const y1 = nsdf[chosen - 1] ?? nsdf[chosen];
  const y2 = nsdf[chosen];
  const y3 = nsdf[chosen + 1] ?? nsdf[chosen];
  const denom = y1 - 2 * y2 + y3;
  let tRefined = chosen;
  if (denom !== 0) tRefined = chosen + (0.5 * (y1 - y3)) / denom;

  const clarity = Math.max(0, Math.min(1, y2));
  const freq = sampleRate / tRefined;
  if (freq < 40 || freq > 2000) return { freq: -1, clarity };
  return { freq, clarity };
}

// Chroma vector from FFT magnitude spectrum.
// Slightly weighted toward lower octaves so root notes carry more influence.
export function computeChroma(
  spectrum: Float32Array,
  sampleRate: number,
  fftSize: number,
): number[] {
  const chroma = new Array(12).fill(0);
  const minFreq = 55; // A1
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
  { name: "7", intervals: [0, 4, 7, 10] },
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
  // Track the true top-two cosine scores in one pass. When a new best is
  // found, demote the previous best to second so `second` is always the
  // second-highest dot product across all templates.
  let bestLabel = "";
  let bestScore = -Infinity;
  let secondScore = -Infinity;
  for (const t of ALL_TEMPLATES) {
    let dot = 0;
    for (let i = 0; i < 12; i++) dot += c[i] * t.vec[i];
    if (dot > bestScore) {
      secondScore = bestScore;
      bestScore = dot;
      bestLabel = t.label;
    } else if (dot > secondScore) {
      secondScore = dot;
    }
  }
  if (bestScore < 0) return null;
  const runnerUp = secondScore === -Infinity ? 0 : secondScore;
  const margin = bestScore - runnerUp;
  const confidence = Math.max(0, Math.min(1, bestScore * 0.6 + margin * 2.5));
  return { label: bestLabel, confidence };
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
