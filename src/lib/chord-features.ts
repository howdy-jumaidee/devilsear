// What the chord model listens to: how strong each of the twelve pitch classes
// is, in five registers from the lowest string up, how much of it is left when
// expected overtones are taken away, and which note is the bass.

/** Centres of the registers as MIDI numbers, an octave apart: E2 to E6. */
const REGISTERS = [40, 52, 64, 76, 88];
export const FEATURES_PER_PITCH_CLASS = REGISTERS.length + 2;
export const CHORD_FEATURE_COUNT = 12 * FEATURES_PER_PITCH_CLASS;

const MIN_HZ = 36;
const MAX_HZ = 2600;
const FLOOR_DB = 45;
const MIDI_LOW = 24;
const MIDI_SPAN = 80;
const MAX_PEAKS = 512;

const peakMidi = new Float64Array(MAX_PEAKS);
const peakMag = new Float64Array(MAX_PEAKS);
const noteMag = new Float64Array(MIDI_SPAN);
const played = new Float64Array(MIDI_SPAN);

// Every string also sounds its third, fifth, sixth and seventh harmonic, which
// are other notes: a fifth, a major third, a fifth and a minor seventh. Steps
// up in semitones, and how strong each one gets on a guitar or a piano.
const OVERTONES = [
  [19, 0.35],
  [28, 0.2],
  [31, 0.12],
  [34, 0.08],
];

// Above the noise floor, 0 to 1 on a decibel scale, the way an ear hears it.
function loudness(mag: number, max: number): number {
  return mag > 0 ? Math.max(0, 1 + (20 * Math.log10(mag / max)) / FLOOR_DB) : 0;
}

/**
 * Reads a decibel spectrum into out: for every pitch class from C, one value
 * per register, then the value without overtones, then the bass value. Returns false when there is no sound.
 */
export function chordFeatures(
  spectrum: Float32Array,
  sampleRate: number,
  fftSize: number,
  out: Float32Array,
): boolean {
  out.fill(0);
  const hzPerBin = sampleRate / fftSize;
  const first = Math.max(1, Math.floor(MIN_HZ / hzPerBin));
  const last = Math.min(spectrum.length - 2, Math.ceil(MAX_HZ / hzPerBin));

  let top = -Infinity;
  for (let k = first; k <= last; k++) if (spectrum[k] > top) top = spectrum[k];
  if (!(top > -100)) return false;

  // Peaks, with a parabola through each for the pitch between two bins.
  let peaks = 0;
  for (let k = first; k <= last && peaks < MAX_PEAKS; k++) {
    const b = spectrum[k];
    const a = spectrum[k - 1];
    const c = spectrum[k + 1];
    if (b < top - FLOOR_DB || !(b > a && b >= c)) continue;
    let delta = 0;
    if (b - a < 30 && b - c < 30) delta = (0.5 * (a - c)) / (a - 2 * b + c);
    peakMidi[peaks] = 69 + 12 * Math.log2(((k + delta) * hzPerBin) / 440);
    peakMag[peaks] = Math.pow(10, (b - 0.25 * (a - c) * delta - top) / 20);
    peaks++;
  }
  if (peaks === 0) return false;

  // How far the whole instrument is from concert pitch, from the strong peaks.
  let sin = 0;
  let cos = 0;
  for (let i = 0; i < peaks; i++) {
    if (peakMag[i] < 0.1) continue;
    const angle = 2 * Math.PI * peakMidi[i];
    sin += peakMag[i] * Math.sin(angle);
    cos += peakMag[i] * Math.cos(angle);
  }
  const offset = Math.max(-0.35, Math.min(0.35, Math.atan2(sin, cos) / (2 * Math.PI)));

  // One value per key. Sound between two keys counts for less.
  noteMag.fill(0);
  for (let i = 0; i < peaks; i++) {
    const midi = peakMidi[i] - offset;
    const key = Math.round(midi);
    const slot = key - MIDI_LOW;
    if (slot < 0 || slot >= MIDI_SPAN) continue;
    noteMag[slot] = Math.max(noteMag[slot], peakMag[i] * Math.cos(Math.PI * (midi - key)));
  }
  let max = 0;
  for (let i = 0; i < MIDI_SPAN; i++) max = Math.max(max, noteMag[i]);
  if (max <= 0) return false;

  for (let r = 0; r < REGISTERS.length; r++) {
    for (let i = 0; i < MIDI_SPAN; i++) {
      const key = i + MIDI_LOW;
      let near = 1 - Math.abs(key - REGISTERS[r]) / 12;
      if (r === 0 && key < REGISTERS[0]) near = 1;
      if (near <= 0 || noteMag[i] <= 0) continue;
      const at = (key % 12) * FEATURES_PER_PITCH_CLASS + r;
      out[at] = Math.max(out[at], loudness(noteMag[i], max) * near);
    }
  }

  // From the bottom up: what a lower note explains is not a note of its own.
  played.set(noteMag);
  for (let i = 0; i < MIDI_SPAN; i++) {
    if (played[i] <= 0) continue;
    for (const [up, share] of OVERTONES) {
      if (i + up < MIDI_SPAN) played[i + up] = Math.max(0, played[i + up] - played[i] * share);
    }
  }
  for (let i = 0; i < MIDI_SPAN; i++) {
    const at = ((i + MIDI_LOW) % 12) * FEATURES_PER_PITCH_CLASS + REGISTERS.length;
    out[at] = Math.max(out[at], loudness(played[i], max));
  }

  // The bass: the lowest key that is clearly there. A guitar body hums near
  // 100 Hz without overtones, so a low key needs its octave or its twelfth.
  // Keys above it count for less the higher they are.
  let lowest = -1;
  for (let i = 0; i < MIDI_SPAN; i++) {
    const level = loudness(noteMag[i], max);
    if (level < 0.45) continue;
    const over = Math.max(noteMag[i + 12] ?? 0, noteMag[i + 19] ?? 0);
    if (over < noteMag[i] * 0.08) continue;
    if (lowest < 0) lowest = i;
    const at = ((i + MIDI_LOW) % 12) * FEATURES_PER_PITCH_CLASS + REGISTERS.length + 1;
    out[at] = Math.max(out[at], level * Math.exp(-(i - lowest) / 5));
  }
  return true;
}
