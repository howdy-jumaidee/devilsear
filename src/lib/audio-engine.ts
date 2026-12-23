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
  buf: Float32Array,
  sampleRate: number,
): { freq: number; clarity: number } {
  // Use up to 4096 samples of the 8192 buffer: ~93 ms at 44.1 kHz — still
  // ~7.5 periods of low E, and keeps the O(W·τ) work under budget.
  const SIZE = Math.min(buf.length, 4096);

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

// Chord templates, kept tight (maj / min / dom7) until DE-24 adds more types.
// Essential tones are the notes that must be audible for the chord to count as
// complete; on guitar a dominant seventh often omits its fifth, so only root,
// major third and minor seventh are required for "7".
const TEMPLATES: { name: string; intervals: number[]; essential: number[] }[] = [
  { name: "maj", intervals: [0, 4, 7], essential: [0, 4, 7] },
  { name: "min", intervals: [0, 3, 7], essential: [0, 3, 7] },
  { name: "7", intervals: [0, 4, 7, 10], essential: [0, 4, 10] },
];

// A Blackman window (alpha 0.16) leaks into bins +-1 at 0.25 / 0.42 (~0.60)
// of the peak. On low guitar strings one bin (~5.4 Hz) is close to one
// semitone, so every strong note bleeds symmetrically into its two neighbours.
const BLACKMAN_SIDELOBE_RATIO = 0.6;
// A chord tone at or above one quarter of the loudest pitch class counts as
// clearly audible; below it, the chord looks incomplete (e.g. a power chord).
const TONE_PRESENT_FLOOR = 0.25;
// Lead in complete fit over the best non subset rival needed for full
// confidence; when two chords fit equally well (e.g. C and Em inside Cmaj7),
// confidence drops to RIVAL_TIE_FLOOR.
const RIVAL_MARGIN_CLEAR = 0.35;
const RIVAL_TIE_FLOOR = 0.3;

function buildTemplate(intervals: number[], root: number): number[] {
  const v = new Array(12).fill(0);
  for (let i = 0; i < intervals.length; i++) {
    v[(root + intervals[i]) % 12] = 1;
  }
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return v.map((x) => x / norm);
}

const ALL_TEMPLATES: {
  label: string;
  root: number;
  type: string;
  essential: number[];
  inChord: boolean[];
  vec: number[];
}[] = [];
for (let root = 0; root < 12; root++) {
  for (const t of TEMPLATES) {
    const inChord = new Array<boolean>(12).fill(false);
    for (const iv of t.intervals) inChord[(root + iv) % 12] = true;
    ALL_TEMPLATES.push({
      label: `${NOTE_NAMES[root]}${t.name === "maj" ? "" : t.name}`,
      root,
      type: t.name,
      essential: t.essential.map((iv) => (root + iv) % 12),
      inChord,
      vec: buildTemplate(t.intervals, root),
    });
  }
}

const cleanScratch = new Float64Array(12);
const bleedScratch = new Float64Array(12);
const completeFitScratch = new Float64Array(ALL_TEMPLATES.length);

export function bestChord(chroma: number[]): { label: string; confidence: number } | null {
  let rawNormSq = 0;
  for (let i = 0; i < 12; i++) rawNormSq += chroma[i] * chroma[i];
  if (Math.sqrt(rawNormSq) < 0.01) return null;

  // Subtract symmetric side lobe bleed around each local peak. Because no
  // major, minor or dominant seventh chord has two adjacent semitones, a real
  // chord tone is never cancelled by its neighbour's bleed.
  bleedScratch.fill(0);
  for (let i = 0; i < 12; i++) {
    const prev = (i + 11) % 12;
    const next = (i + 1) % 12;
    const center = chroma[i];
    const left = chroma[prev];
    const right = chroma[next];
    if (center > left && center > right) {
      const bleed = Math.min(left, right, center * BLACKMAN_SIDELOBE_RATIO);
      if (bleed > bleedScratch[prev]) bleedScratch[prev] = bleed;
      if (bleed > bleedScratch[next]) bleedScratch[next] = bleed;
    }
  }

  let peak = 0;
  let normSq = 0;
  for (let i = 0; i < 12; i++) {
    const v = Math.max(0, chroma[i] - bleedScratch[i]);
    cleanScratch[i] = v;
    if (v > peak) peak = v;
    normSq += v * v;
  }
  const norm = Math.sqrt(normSq);
  if (norm < 0.01 || peak < 0.01) return null;

  let bestIdx = -1;
  let bestFit = -Infinity;

  for (let ti = 0; ti < ALL_TEMPLATES.length; ti++) {
    const t = ALL_TEMPLATES[ti];
    let dot = 0;
    let inEnergySq = 0;
    let maxOutside = 0;
    for (let i = 0; i < 12; i++) {
      const v = cleanScratch[i];
      dot += v * t.vec[i];
      if (t.inChord[i]) {
        inEnergySq += v * v;
      } else {
        const rel = v / peak;
        if (rel > maxOutside) maxOutside = rel;
      }
    }
    const cos = dot / norm;

    let minTone = Infinity;
    for (let i = 0; i < t.essential.length; i++) {
      const rel = cleanScratch[t.essential[i]] / peak;
      if (rel < minTone) minTone = rel;
    }
    const completeness = Math.min(1, minTone / TONE_PRESENT_FLOOR);
    const completeFit = cos * completeness;
    completeFitScratch[ti] = completeFit;

    const inEnergyFraction = inEnergySq / normSq;
    const outsideFit = Math.max(0, 1 - maxOutside * maxOutside);
    const fit = completeFit * inEnergyFraction * outsideFit;

    if (fit > bestFit) {
      bestFit = fit;
      bestIdx = ti;
    }
  }

  if (bestIdx < 0 || bestFit <= 0) return null;

  // Compare the winner's complete fit against the strongest non subset rival.
  // Extended chords such as maj7, m7 and 6 contain two complete triads (e.g. C
  // and Em inside Cmaj7), so a close rival lowers confidence. A dominant
  // seventh naturally contains its own major triad, so skip that strict subset.
  const best = ALL_TEMPLATES[bestIdx];
  let rivalFit = 0;
  for (let ti = 0; ti < ALL_TEMPLATES.length; ti++) {
    if (ti === bestIdx) continue;
    const t = ALL_TEMPLATES[ti];
    if (best.type === "7" && t.type === "maj" && best.root === t.root) continue;
    if (completeFitScratch[ti] > rivalFit) rivalFit = completeFitScratch[ti];
  }

  const margin = Math.max(0, completeFitScratch[bestIdx] - rivalFit);
  const marginFactor =
    RIVAL_TIE_FLOOR + (1 - RIVAL_TIE_FLOOR) * Math.min(1, margin / RIVAL_MARGIN_CLEAR);
  const confidence = Math.max(0, Math.min(1, bestFit * marginFactor));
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
