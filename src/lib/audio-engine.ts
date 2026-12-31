// Shared audio engine: single mic stream, single AudioContext + AnalyserNode.
// Autocorrelation for pitch, chroma vector for chord.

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

// Scratch buffers for peak extraction and octave resolved overtone subtraction
// inside analyzeChordSpectrum. MIDI 33 (A1, 55 Hz) through MIDI 95 (B6, 1976 Hz)
// covers the full chroma range.
const MAX_SPECTRUM_PEAKS = 512;
const CHROMA_MIDI_MIN = 33;
const CHROMA_MIDI_MAX = 95;
const CHROMA_MIDI_SPAN = CHROMA_MIDI_MAX - CHROMA_MIDI_MIN + 1;
// Expected upper bound of a real string's non octave harmonics relative to the
// note below: 3rd harmonic (+19 semitones, fifth), 5th (+28, major third) and
// 6th (+31, fifth). Subtracting these at the MIDI note level keeps overtones of
// a plain major chord from looking like maj7 or add9 while leaving genuine
// played notes (which sit in octaves without a parent fundamental below, or
// exceed the overtone level) intact.
const HARMONIC_3_RATIO = 0.35;
const HARMONIC_5_RATIO = 0.2;
const HARMONIC_6_RATIO = 0.12;
// Lowest note region for bass detection (A1 to B4 covers guitar bass strings
// and piano left hand / high chord voicings).
const BASS_MAX_FREQ = 500;
const peakFreqScratch = new Float64Array(MAX_SPECTRUM_PEAKS);
const peakMidiScratch = new Float64Array(MAX_SPECTRUM_PEAKS);
const peakMagScratch = new Float64Array(MAX_SPECTRUM_PEAKS);
const midiMagScratch = new Float64Array(CHROMA_MIDI_SPAN);
const midiCleanScratch = new Float64Array(CHROMA_MIDI_SPAN);

export type ChordSpectrum = {
  /** 12 pitch class buckets (C through B), scaled so peak equals 1. */
  chroma: number[];
  /** 12 bass pitch class weights (peak equals 1, or all zeros when unclear). */
  bass: number[];
  /** Fraction (0 to 1) of peak energy explained by one fundamental's harmonics. */
  singleNoteRatio: number;
};

export type ChordContext = {
  bass?: number[];
  singleNoteRatio?: number;
};

// True when peak i has a second or third harmonic at 12 percent of its level or
// more, the way a plucked string does and a body resonance does not.
function hasOvertone(i: number, peakCount: number): boolean {
  for (let j = i + 1; j < peakCount; j++) {
    const r = peakFreqScratch[j] / peakFreqScratch[i];
    if (r > 3.09) return false;
    const isHarmonic = Math.abs(r - 2) < 0.03 || Math.abs(r - 3) < 0.03;
    if (isHarmonic && peakMagScratch[j] >= peakMagScratch[i] * 0.12) return true;
  }
  return false;
}

// Extract harmonic cleaned chroma, bass note weights and single note ratio from
// an FFT dB spectrum.
// Uses only local spectral peaks with parabolic frequency refinement so the
// Blackman window main lobe on low strings does not bleed into neighbouring
// semitones. Estimates a small tuning offset per frame, subtracts expected 3rd,
// 5th and 6th harmonics at the MIDI note level, then folds into 12 pitch
// classes with a gentle bass weight.
export function analyzeChordSpectrum(
  spectrum: Float32Array,
  sampleRate: number,
  fftSize: number,
): ChordSpectrum {
  const chroma = new Array<number>(12).fill(0);
  const bass = new Array<number>(12).fill(0);
  const minFreq = 55; // A1
  const maxFreq = 2000;
  const minBin = Math.max(1, Math.floor((minFreq * fftSize) / sampleRate));
  const maxBin = Math.min(spectrum.length - 2, Math.ceil((maxFreq * fftSize) / sampleRate));

  let peakCount = 0;
  let maxMag = 0;
  let totalEnergySq = 0;

  for (let k = minBin; k <= maxBin; k++) {
    const b = spectrum[k];
    if (!isFinite(b) || b < -80) continue;
    const a = spectrum[k - 1];
    const c = spectrum[k + 1];
    if (!(b > a && b >= c)) continue;

    // Parabolic interpolation in dB refines the true peak frequency between
    // bins. Skip interpolation when a neighbour sits at the floor (such as
    // single bin synthetic spectra) so the bin centre stays exact.
    let delta = 0;
    let peakDb = b;
    if (isFinite(a) && isFinite(c) && b - a < 30 && b - c < 30) {
      const denom = a - 2 * b + c;
      if (denom < 0) {
        delta = Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom));
        peakDb = b - 0.25 * (a - c) * delta;
      }
    }

    const freq = ((k + delta) * sampleRate) / fftSize;
    if (freq < minFreq || freq > maxFreq) continue;
    const mag = Math.pow(10, peakDb / 20);
    if (!isFinite(mag) || mag < 1e-4) continue;

    if (peakCount < MAX_SPECTRUM_PEAKS) {
      peakFreqScratch[peakCount] = freq;
      peakMidiScratch[peakCount] = 69 + 12 * Math.log2(freq / 440);
      peakMagScratch[peakCount] = mag;
      peakCount++;
      if (mag > maxMag) maxMag = mag;
      totalEnergySq += mag * mag;
    }
  }

  if (peakCount === 0 || maxMag <= 0) {
    return { chroma, bass, singleNoteRatio: 0 };
  }

  // Estimate per frame tuning offset from the strong peaks (circular mean of
  // fractional semitone error), clamped to +-35 cents so a sharp or flat
  // guitar lands cleanly on its pitch classes without drifting a semitone.
  let sinSum = 0;
  let cosSum = 0;
  const tuningFloor = maxMag * 0.1;
  for (let i = 0; i < peakCount; i++) {
    const mag = peakMagScratch[i];
    if (mag < tuningFloor) continue;
    const mf = peakMidiScratch[i];
    const angle = (mf - Math.round(mf)) * 2 * Math.PI;
    sinSum += mag * Math.sin(angle);
    cosSum += mag * Math.cos(angle);
  }
  const rawOffset = sinSum !== 0 || cosSum !== 0 ? Math.atan2(sinSum, cosSum) / (2 * Math.PI) : 0;
  const tuningOffset = Math.max(-0.35, Math.min(0.35, rawOffset));

  // Single note check: if nearly all peak energy sits on the integer harmonic
  // series {1..10} * f0 of one peak, the sound is a single ringing string or
  // octave, not a chord (even when its 3rd harmonic looks like a fifth).
  let singleNoteRatio = 0;
  if (totalEnergySq > 0) {
    const f0Floor = maxMag * 0.08;
    for (let i = 0; i < peakCount; i++) {
      if (peakMagScratch[i] < f0Floor) continue;
      const f0 = peakFreqScratch[i];
      let explainedSq = 0;
      for (let j = 0; j < peakCount; j++) {
        const ratio = peakFreqScratch[j] / f0;
        const h = Math.round(ratio);
        if (h >= 1 && h <= 10 && Math.abs(ratio - h) / h < 0.025) {
          const m = peakMagScratch[j];
          explainedSq += m * m;
        }
      }
      const sc = explainedSq / totalEnergySq;
      if (sc > singleNoteRatio) singleNoteRatio = sc;
    }
  }

  // Bass detection: find the lowest strong note in the spectrum. On a real
  // guitar, acoustic body resonances (around 100 Hz and 200 Hz) lack integer
  // overtones, whereas a plucked bass string excites 2f and 3f. Only prefer
  // harmonic support when the spectrum contains harmonics at all, so pure sine
  // chords still pick their lowest tone cleanly.
  let hasAnyHarmonics = false;
  const harmCheckFloor = maxMag * 0.15;
  for (let i = 0; i < peakCount && !hasAnyHarmonics; i++) {
    const pm = peakMagScratch[i];
    if (pm < harmCheckFloor) continue;
    const pf = peakFreqScratch[i];
    for (let j = i + 1; j < peakCount; j++) {
      const r = peakFreqScratch[j] / pf;
      if (r > 2.06) break;
      if (Math.abs(r - 2) < 0.03 && peakMagScratch[j] >= pm * 0.12) {
        hasAnyHarmonics = true;
        break;
      }
    }
  }

  let lowestBassMidi = Infinity;
  const bassCandidateFloor = maxMag * 0.12;
  // First pass finds the lowest qualifying bass note.
  for (let i = 0; i < peakCount; i++) {
    const pf = peakFreqScratch[i];
    if (pf > BASS_MAX_FREQ) break;
    const pm = peakMagScratch[i];
    if (pm < bassCandidateFloor) continue;
    const harmSupport = !hasAnyHarmonics || hasOvertone(i, peakCount) ? 1 : 0.15;
    const adjusted = peakMidiScratch[i] - tuningOffset;
    const dist = Math.abs(adjusted - Math.round(adjusted));
    const inTune = Math.max(0, 1 - dist / 0.45);
    const eff = (pm / maxMag) * harmSupport * (0.3 + 0.7 * inTune);
    if (eff >= 0.16) {
      lowestBassMidi = adjusted;
      break;
    }
  }

  // Second pass weights low notes decaying exponentially above the lowest bass
  // note (4 semitone decay constant), so the lowest strong pitch dominates.
  if (isFinite(lowestBassMidi)) {
    for (let i = 0; i < peakCount; i++) {
      const pf = peakFreqScratch[i];
      if (pf > BASS_MAX_FREQ) break;
      const pm = peakMagScratch[i];
      if (pm < bassCandidateFloor) continue;
      const harmSupport = !hasAnyHarmonics || hasOvertone(i, peakCount) ? 1 : 0.15;
      const adjusted = peakMidiScratch[i] - tuningOffset;
      const midi = Math.round(adjusted);
      const dist = Math.abs(adjusted - midi);
      const inTune = Math.max(0, 1 - dist / 0.45);
      const eff = (pm / maxMag) * harmSupport * (0.3 + 0.7 * inTune);
      if (eff < 0.16) continue;
      const heightPenalty = Math.exp(-Math.max(0, adjusted - lowestBassMidi) / 4);
      const pc = ((midi % 12) + 12) % 12;
      bass[pc] += eff * heightPenalty;
    }
    const bassMax = Math.max(...bass);
    if (bassMax > 0) for (let i = 0; i < 12; i++) bass[i] /= bassMax;
  }

  midiMagScratch.fill(0);
  for (let i = 0; i < peakCount; i++) {
    const pf = peakFreqScratch[i];
    const mf = peakMidiScratch[i];
    const adjusted = mf - tuningOffset;
    const midi = Math.round(adjusted);
    if (midi < CHROMA_MIDI_MIN || midi > CHROMA_MIDI_MAX) continue;
    const dist = Math.abs(adjusted - midi);
    // Cosine taper across the +-0.5 semitone cell: in tune peaks keep full
    // weight while mid semitone body resonances and noise fade toward zero.
    const pitchWeight = Math.cos(Math.PI * dist);
    if (pitchWeight <= 0) continue;

    // Acoustic guitar bodies have a damped air cavity resonance (Helmholtz A0,
    // roughly 90 to 130 Hz) that rings without integer overtones, whereas a
    // plucked low string always excites strong 2f or 3f harmonics. Downweight
    // unsupported peaks below 150 Hz only when the spectrum has harmonics at
    // all, leaving pure sine tones and mid register strings untouched.
    let bodyFactor = 1;
    if (hasAnyHarmonics && pf < 150) {
      const pm = peakMagScratch[i];
      let maxHarmRatio = 0;
      for (let j = i + 1; j < peakCount; j++) {
        const r = peakFreqScratch[j] / pf;
        if (r > 3.09) break;
        if (Math.abs(r - 2) < 0.03 || Math.abs(r - 3) < 0.03) {
          const hr = peakMagScratch[j] / pm;
          if (hr > maxHarmRatio) maxHarmRatio = hr;
        }
      }
      if (maxHarmRatio < 0.12) {
        bodyFactor = 0.25 + 0.75 * (maxHarmRatio / 0.12);
      }
    }

    midiMagScratch[midi - CHROMA_MIDI_MIN] += peakMagScratch[i] * pitchWeight * bodyFactor;
  }

  // Subtract non octave overtones bottom up from each lower note. A real
  // guitar or piano partial at +19 (3rd harmonic), +28 (5th) or +31 (6th)
  // semitones can be explained by a strong fundamental below it; genuine
  // played notes either have no parent below or rise well above the overtone.
  for (let i = 0; i < CHROMA_MIDI_SPAN; i++) {
    midiCleanScratch[i] = midiMagScratch[i];
  }
  for (let i = 0; i < CHROMA_MIDI_SPAN; i++) {
    const h1 = midiCleanScratch[i];
    if (h1 <= 0) continue;
    if (i + 19 < CHROMA_MIDI_SPAN) {
      midiCleanScratch[i + 19] = Math.max(0, midiCleanScratch[i + 19] - h1 * HARMONIC_3_RATIO);
    }
    if (i + 28 < CHROMA_MIDI_SPAN) {
      midiCleanScratch[i + 28] = Math.max(0, midiCleanScratch[i + 28] - h1 * HARMONIC_5_RATIO);
    }
    if (i + 31 < CHROMA_MIDI_SPAN) {
      midiCleanScratch[i + 31] = Math.max(0, midiCleanScratch[i + 31] - h1 * HARMONIC_6_RATIO);
    }
  }

  // Combine octaves of the same pitch class in L2 so a single low string with
  // strong octave harmonics does not triple count against upper chord tones,
  // with flat weight across the chord voicing range up to C5 (MIDI 72).
  for (let i = 0; i < CHROMA_MIDI_SPAN; i++) {
    const mag = midiCleanScratch[i];
    if (mag <= 0) continue;
    const midi = CHROMA_MIDI_MIN + i;
    const octaveWeight = midi <= 72 ? 1 : Math.max(0.45, 1 - (midi - 72) / 42);
    const weighted = mag * octaveWeight;
    chroma[midi % 12] += weighted * weighted;
  }
  for (let i = 0; i < 12; i++) chroma[i] = Math.sqrt(chroma[i]);

  const max = Math.max(...chroma);
  if (max > 0) for (let i = 0; i < 12; i++) chroma[i] /= max;
  return { chroma, bass, singleNoteRatio };
}

export function computeChroma(
  spectrum: Float32Array,
  sampleRate: number,
  fftSize: number,
): number[] {
  return analyzeChordSpectrum(spectrum, sampleRate, fftSize).chroma;
}

// Group 1 chord templates: triads, power chords, suspended, sixth, seventh and
// add9 chords. Essential tones are the notes that must be audible for a chord
// to count as complete; on guitar, four note chords (7, 6, maj7, m7, add9)
// often omit the fifth, so only root, third and colour tone are required.
const TEMPLATES: {
  name: string;
  intervals: number[];
  essential: number[];
  size: number;
  /** The extra note that makes this more than a triad. */
  colour?: number;
}[] = [
  { name: "maj", intervals: [0, 4, 7], essential: [0, 4, 7], size: 3 },
  { name: "min", intervals: [0, 3, 7], essential: [0, 3, 7], size: 3 },
  { name: "7", intervals: [0, 4, 7, 10], essential: [0, 4, 10], size: 4, colour: 10 },
  { name: "5", intervals: [0, 7], essential: [0, 7], size: 2 },
  { name: "sus2", intervals: [0, 2, 7], essential: [0, 2, 7], size: 3 },
  { name: "sus4", intervals: [0, 5, 7], essential: [0, 5, 7], size: 3 },
  { name: "6", intervals: [0, 4, 7, 9], essential: [0, 4, 7, 9], size: 4, colour: 9 },
  { name: "maj7", intervals: [0, 4, 7, 11], essential: [0, 4, 11], size: 4, colour: 11 },
  { name: "m7", intervals: [0, 3, 7, 10], essential: [0, 3, 10], size: 4, colour: 10 },
  { name: "dim", intervals: [0, 3, 6], essential: [0, 3, 6], size: 3 },
  { name: "aug", intervals: [0, 4, 8], essential: [0, 4, 8], size: 3 },
  { name: "add9", intervals: [0, 2, 4, 7], essential: [0, 2, 4, 7], size: 4, colour: 2 },
];

// A Blackman window (alpha 0.16) leaks symmetrically into bins +-1 at 0.25 / 0.42
// (~0.60) of the peak. Only subtract when both neighbours are comparable (within
// a factor of 2) so a genuine adjacent semitone like B next to C in Cmaj7 is
// never cancelled when C# is quiet.
const BLACKMAN_SIDELOBE_RATIO = 0.6;
// A chord tone at or above one quarter of the loudest pitch class counts as
// clearly audible; below it, the chord looks incomplete.
const TONE_PRESENT_FLOOR = 0.25;
// A power chord needs both root and fifth audible and a clear absence of any
// third (or suspended second/fourth).
const POWER_TONE_FLOOR = 0.25;
const POWER_THIRD_CEILING = 0.1;
// The note that turns a triad into a richer chord has to be heard clearly, at
// half the loudest pitch class. Ringing strings and leftover overtones put
// quieter ones on top of a plain triad all the time.
const COLOUR_FLOOR = 0.5;
// Small simplicity preference for triads over four note extensions whose extra
// note can be mimicked by overtones (maj7, 6, add9). Dominant 7th and minor 7th
// have minor sevenths that are not strong low harmonics of a major/minor triad.
const OVERTONE_EXTENSION_PARSIMONY = 0.95;
// Modest bonus for matching the detected bass note. Resolves identical note
// twins (C6 vs Am7, Csus2 vs Gsus4, Caug inversions) without breaking chord
// inversions whose notes are unambiguous.
const BASS_ROOT_BONUS = 0.12;
// Lead in bass weight needed to treat an identical note twin as resolved by the
// bass; below this the bass is unclear and confidence drops.
const BASS_TWIN_CLEAR = 0.35;
// Single note harmonicity band: above SINGLE_NOTE_CEIL the spectrum is fully
// explained by one fundamental and its overtones, so no chord is named.
const SINGLE_NOTE_FLOOR = 0.9;
const SINGLE_NOTE_CEIL = 0.97;
// Lead in complete fit over the best non subset rival needed for full
// confidence; when a non subset rival fits almost as well (such as a superset
// with a real colour tone, or two overlapping chords inside an unknown chord
// like m7b5 or 9), confidence drops toward RIVAL_TIE_FLOOR.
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

type CompiledTemplate = {
  label: string;
  root: number;
  type: string;
  size: number;
  mask: number;
  essential: number[];
  colour: number | null;
  inChord: boolean[];
  vec: number[];
};

const ALL_TEMPLATES: CompiledTemplate[] = [];
for (let root = 0; root < 12; root++) {
  for (const t of TEMPLATES) {
    const inChord = new Array<boolean>(12).fill(false);
    let mask = 0;
    for (const iv of t.intervals) {
      const pc = (root + iv) % 12;
      inChord[pc] = true;
      mask |= 1 << pc;
    }
    ALL_TEMPLATES.push({
      label: `${NOTE_NAMES[root]}${t.name === "maj" ? "" : t.name}`,
      root,
      type: t.name,
      size: t.size,
      mask,
      essential: t.essential.map((iv) => (root + iv) % 12),
      colour: t.colour === undefined ? null : (root + t.colour) % 12,
      inChord,
      vec: buildTemplate(t.intervals, root),
    });
  }
}

const cleanScratch = new Float64Array(12);
const bleedScratch = new Float64Array(12);
const completeFitScratch = new Float64Array(ALL_TEMPLATES.length);
const fitScratch = new Float64Array(ALL_TEMPLATES.length);
const scoreScratch = new Float64Array(ALL_TEMPLATES.length);

export function bestChord(
  chroma: number[],
  context?: ChordContext,
): { label: string; confidence: number } | null {
  let rawNormSq = 0;
  for (let i = 0; i < 12; i++) rawNormSq += chroma[i] * chroma[i];
  if (Math.sqrt(rawNormSq) < 0.01) return null;

  // Subtract symmetric side lobe bleed around each local peak when no spectrum
  // context is given (or if a raw chroma with Blackman skirt bleed is passed).
  // Require both neighbours to be within a factor of 2 so one sided adjacent
  // semitones (such as B and C in Cmaj7) are never removed.
  bleedScratch.fill(0);
  if (!context) {
    for (let i = 0; i < 12; i++) {
      const prev = (i + 11) % 12;
      const next = (i + 1) % 12;
      const center = chroma[i];
      const left = chroma[prev];
      const right = chroma[next];
      if (center > left && center > right) {
        const minSide = Math.min(left, right);
        const maxSide = Math.max(left, right);
        if (maxSide > 0 && minSide >= 0.5 * maxSide) {
          const bleed = Math.min(minSide, center * BLACKMAN_SIDELOBE_RATIO);
          if (bleed > bleedScratch[prev]) bleedScratch[prev] = bleed;
          if (bleed > bleedScratch[next]) bleedScratch[next] = bleed;
        }
      }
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

  const bass = context?.bass;
  let hasBass = false;
  if (bass) {
    for (let i = 0; i < 12; i++) {
      if (bass[i] > 0.01) {
        hasBass = true;
        break;
      }
    }
  }

  let bestIdx = -1;
  let bestScore = -Infinity;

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
    const toneFloor = t.type === "5" ? POWER_TONE_FLOOR : TONE_PRESENT_FLOOR;
    const colourFit = t.colour === null ? 1 : cleanScratch[t.colour] / peak / COLOUR_FLOOR;
    const completeness = Math.min(1, minTone / toneFloor, colourFit);
    const completeFit = cos * completeness;
    completeFitScratch[ti] = completeFit;
    const inEnergyFraction = inEnergySq / normSq;
    const outsideFit = Math.max(0, 1 - maxOutside * maxOutside);

    let extraFactor = 1;
    if (t.type === "5") {
      // A power chord requires a clear absence of any third (m3, M3) and
      // suspended tones (2, 4), while tolerating quiet distant overtones.
      const m3 = cleanScratch[(t.root + 3) % 12] / peak;
      const M3 = cleanScratch[(t.root + 4) % 12] / peak;
      const sus2 = cleanScratch[(t.root + 2) % 12] / peak;
      const sus4 = cleanScratch[(t.root + 5) % 12] / peak;
      const conflict = Math.max(m3, M3, sus2 * 0.8, sus4 * 0.8);
      const ratio = conflict / POWER_THIRD_CEILING;
      extraFactor = Math.max(0, 1 - ratio * ratio);
    } else if (t.type === "dim") {
      // A diminished triad [0, 3, 6] is identical to the upper three notes of
      // a dominant seventh chord rooted a major third below (e.g. Fdim inside
      // C#7) and to the lower three notes of m7b5. When a clear bass is heard
      // on another pitch (such as the fifth or seventh of a rootless 7th hit),
      // do not name it as a diminished triad.
      if (hasBass && bass && bass[t.root] < 0.35) {
        extraFactor = 0.4;
      }
      // Require cleaner outside silence so m7b5 does not collapse to dim.
      const dimOutside = Math.max(0, 1 - (maxOutside / 0.35) * (maxOutside / 0.35));
      extraFactor *= dimOutside;
    } else if (t.type === "maj7" || t.type === "6" || t.type === "add9") {
      extraFactor = OVERTONE_EXTENSION_PARSIMONY;
    }

    const fit = completeFit * inEnergyFraction * outsideFit * extraFactor;
    fitScratch[ti] = fit;

    const bassWeight = hasBass && bass ? bass[t.root] : 0;
    const score = fit * (1 + BASS_ROOT_BONUS * bassWeight);
    scoreScratch[ti] = score;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = ti;
    }
  }

  if (bestIdx < 0 || fitScratch[bestIdx] <= 0) return null;

  const best = ALL_TEMPLATES[bestIdx];
  const bestFit = fitScratch[bestIdx];

  // Compare the winner's complete fit against the strongest non subset rival.
  // Strict subsets of best (such as C and Em inside Cmaj7, or A and C#dim
  // inside A7) are naturally contained in best and skipped. Non subset rivals
  // include supersets (catching C when C7 is really sounding, or C5 when C is
  // decaying) and overlapping chords inside unknown types (such as Cdim and
  // D#m inside Cm7b5, or C7 and Cadd9 inside C9). Identical pitch class twins
  // (C6/Am7, Csus2/Gsus4, aug) are resolved by the bass when clear, and stay
  // tying rivals when the bass is unclear.
  let rivalCompleteFit = 0;
  let twinPenalty = 1;
  for (let ti = 0; ti < ALL_TEMPLATES.length; ti++) {
    if (ti === bestIdx) continue;
    const t = ALL_TEMPLATES[ti];

    if (t.mask === best.mask) {
      const bassLead = hasBass && bass ? bass[best.root] - bass[t.root] : 0;
      if (bassLead < BASS_TWIN_CLEAR) {
        const clarity = Math.max(0, bassLead) / BASS_TWIN_CLEAR;
        const factor = RIVAL_TIE_FLOOR + (1 - RIVAL_TIE_FLOOR) * clarity;
        if (factor < twinPenalty) twinPenalty = factor;
      }
      continue;
    }

    // Strict subset of best (all of t's pitch classes belong to best).
    if ((t.mask & best.mask) === t.mask) {
      continue;
    }

    if (completeFitScratch[ti] > rivalCompleteFit) {
      rivalCompleteFit = completeFitScratch[ti];
    }
  }

  const margin = Math.max(0, completeFitScratch[bestIdx] - rivalCompleteFit);
  const marginFactor =
    RIVAL_TIE_FLOOR + (1 - RIVAL_TIE_FLOOR) * Math.min(1, margin / RIVAL_MARGIN_CLEAR);

  // Suppress chord confidence when the spectrum is explained by a single
  // fundamental and its overtones.
  let singleNoteFactor = 1;
  const snr = context?.singleNoteRatio ?? 0;
  if (snr > SINGLE_NOTE_FLOOR) {
    singleNoteFactor = Math.max(
      0,
      1 - (snr - SINGLE_NOTE_FLOOR) / (SINGLE_NOTE_CEIL - SINGLE_NOTE_FLOOR),
    );
  }

  const confidence = Math.max(
    0,
    Math.min(1, bestFit * marginFactor * twinPenalty * singleNoteFactor),
  );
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
