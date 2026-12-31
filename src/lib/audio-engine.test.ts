import { test, expect, describe } from "bun:test";
import { CHORD_CONFIDENCE_THRESHOLD } from "../components/chord-card";
import { autoCorrelate, bestChord, freqToNote, noteToFreq, CLARITY_MIN } from "./audio-engine";

const SR = 44100;

// Synthesize a plucked-string tone: harmonic stack with a decay envelope
// (higher harmonics decay faster) plus a touch of broadband noise — a stand-in
// for a bright, fast-decaying string (e.g. Argentine strings on a flat-top).
function pluck(f0: number, decayT60: number, noise = 0.04, len = 8192): Float32Array {
  const amps = [0.3, 1, 0.85, 0.6, 0.4, 0.3];
  const buf = new Float32Array(len);
  const k = Math.log(1000) / (decayT60 * SR);
  for (let i = 0; i < len; i++) {
    let s = 0;
    for (let h = 1; h <= amps.length; h++) {
      s +=
        amps[h - 1] * Math.exp(-k * (h - 1) * 0.6 * i) * Math.sin((2 * Math.PI * f0 * h * i) / SR);
    }
    buf[i] = s * Math.exp(-k * i) + noise * (Math.random() * 2 - 1);
  }
  return buf;
}

// The buffer about 93 ms after a pluck: silence in the older half, the pluck in
// the newest half, which is the half the engine reads.
function justPlucked(f0: number, decayT60: number): Float32Array {
  const buf = new Float32Array(8192);
  buf.set(pluck(f0, decayT60, 0.04, 4096), 4096);
  return buf;
}

function whiteNoise(rms: number, len = 8192): Float32Array {
  const buf = new Float32Array(len);
  for (let i = 0; i < len; i++) buf[i] = rms * (Math.random() * 2 - 1) * Math.sqrt(3);
  return buf;
}

// Standard-tuning open strings (Hz), low E through high E.
const STRINGS: { name: string; freq: number; decay: number }[] = [
  { name: "low E", freq: 82.41, decay: 0.35 },
  { name: "A", freq: 110.0, decay: 0.4 },
  { name: "D", freq: 146.83, decay: 0.45 },
  { name: "G", freq: 196.0, decay: 0.5 },
  { name: "B", freq: 246.94, decay: 0.4 },
  { name: "high E", freq: 329.63, decay: 0.3 },
];

test("detects every open string to the correct pitch", () => {
  for (const s of STRINGS) {
    const { freq } = autoCorrelate(justPlucked(s.freq, s.decay), SR);
    const cents = 1200 * Math.log2(freq / s.freq);
    expect(Math.abs(cents)).toBeLessThan(40); // same note, no octave error
    expect(freqToNote(freq).name).toBe(freqToNote(s.freq).name);
  }
});

test("clarity gate accepts every open string, including a fast-decay low E", () => {
  // The regression: a bright, fast-decaying low E produces a lower NSDF peak
  // than the higher strings, yet it is a perfectly valid, correctly-detected
  // note and must clear the gate.
  for (const s of STRINGS) {
    const { freq, clarity } = autoCorrelate(justPlucked(s.freq, s.decay), SR);
    expect(freq).toBeGreaterThan(0);
    expect(clarity).toBeGreaterThanOrEqual(CLARITY_MIN);
  }
});

test("clarity gate still rejects broadband noise", () => {
  for (const rms of [0.05, 0.15, 0.3]) {
    const { clarity } = autoCorrelate(whiteNoise(rms), SR);
    expect(clarity).toBeLessThan(CLARITY_MIN);
  }
});

test("legitimate low-E clarity sits far above the noise floor", () => {
  const lowE = autoCorrelate(justPlucked(82.41, 0.35), SR).clarity;
  const noise = autoCorrelate(whiteNoise(0.15), SR).clarity;
  // There must be a wide, unambiguous corridor between the two.
  expect(lowE - noise).toBeGreaterThan(0.5);
});

test("reads the newest sound in the buffer, not the oldest", () => {
  // The player has just gone from A2 to D3: the older half of the buffer still
  // holds A2, the newer half is all D3. The answer has to be D3 (DE-22).
  const buf = new Float32Array(8192);
  buf.set(pluck(110, 0.4, 0.04, 4096), 0);
  buf.set(pluck(146.83, 0.45, 0.04, 4096), 4096);
  expect(freqToNote(autoCorrelate(buf, SR).freq).name).toBe("D");
});

test("a string that has just gone quiet reads as nothing at once", () => {
  const buf = new Float32Array(8192);
  buf.set(pluck(110, 0.4, 0.04, 4096), 0);
  expect(autoCorrelate(buf, SR).freq).toBe(-1);
});

function chromaOf(entries: [number, number][]): number[] {
  const c = new Array<number>(12).fill(0);
  for (const [pc, val] of entries) c[((pc % 12) + 12) % 12] = val;
  return c;
}

describe("bestChord", () => {
  test("names major, minor and dominant seventh chords with confidence", () => {
    // C major: C, E, G
    const cMaj = bestChord(
      chromaOf([
        [0, 1],
        [4, 0.7],
        [7, 0.8],
      ]),
    );
    expect(cMaj?.label).toBe("C");
    expect(cMaj?.confidence).toBeGreaterThanOrEqual(CHORD_CONFIDENCE_THRESHOLD);

    // A minor: A, C, E
    const aMin = bestChord(
      chromaOf([
        [9, 1],
        [0, 0.7],
        [4, 0.8],
      ]),
    );
    expect(aMin?.label).toBe("Amin");
    expect(aMin?.confidence).toBeGreaterThanOrEqual(CHORD_CONFIDENCE_THRESHOLD);

    // Open guitar C7 often omits its fifth: C, E, Bb
    const c7 = bestChord(
      chromaOf([
        [0, 1],
        [4, 0.8],
        [10, 0.75],
      ]),
    );
    expect(c7?.label).toBe("C7");
    expect(c7?.confidence).toBeGreaterThanOrEqual(CHORD_CONFIDENCE_THRESHOLD);
  });

  test("names a power chord only without a third, and never a single note", () => {
    const power = bestChord(
      chromaOf([
        [0, 1],
        [7, 0.9],
      ]),
    );
    expect(power?.label).toBe("C5");
    expect(power?.confidence).toBeGreaterThanOrEqual(CHORD_CONFIDENCE_THRESHOLD);

    // A quiet third is still a third, so this is neither C5 nor surely C.
    const quietThird = bestChord(
      chromaOf([
        [0, 1],
        [7, 0.85],
        [4, 0.1],
      ]),
    );
    expect(quietThird === null || quietThird.confidence < CHORD_CONFIDENCE_THRESHOLD).toBe(true);

    const single = bestChord(chromaOf([[0, 1]]));
    expect(single === null || single.confidence < CHORD_CONFIDENCE_THRESHOLD).toBe(true);
  });

  test("names maj7, and m7 only when the bass tells it from its twin", () => {
    const cmaj7 = bestChord(
      chromaOf([
        [0, 1],
        [4, 0.7],
        [7, 0.7],
        [11, 0.65],
      ]),
    );
    expect(cmaj7?.label).toBe("Cmaj7");
    expect(cmaj7?.confidence).toBeGreaterThanOrEqual(CHORD_CONFIDENCE_THRESHOLD);

    // Am7 and C6 are the same four notes.
    const notes = chromaOf([
      [9, 1],
      [0, 0.7],
      [4, 0.8],
      [7, 0.75],
    ]);
    const noBass = bestChord(notes);
    expect(noBass === null || noBass.confidence < CHORD_CONFIDENCE_THRESHOLD).toBe(true);

    const am7 = bestChord(notes, { bass: chromaOf([[9, 1]]), singleNoteRatio: 0 });
    expect(am7?.label).toBe("Am7");
    expect(am7?.confidence).toBeGreaterThanOrEqual(CHORD_CONFIDENCE_THRESHOLD);

    const c6 = bestChord(notes, { bass: chromaOf([[0, 1]]), singleNoteRatio: 0 });
    expect(c6?.label).toBe("C6");
  });

  test("clears symmetric Blackman side lobe bleed around a strong low root", () => {
    // Low G2 leaks symmetrically into F# and G# by roughly half its peak.
    const gWithBleed = bestChord(
      chromaOf([
        [7, 1],
        [6, 0.45],
        [8, 0.45],
        [11, 0.6],
        [2, 0.75],
      ]),
    );
    expect(gWithBleed?.label).toBe("G");
    expect(gWithBleed?.confidence).toBeGreaterThanOrEqual(CHORD_CONFIDENCE_THRESHOLD);
  });
});

describe("the whole piano range", () => {
  // A decaying tone with overtones, at the level of an instrument a metre away.
  const tone = (freq: number, sampleRate: number) => {
    const buf = new Float32Array(8192);
    for (let i = 0; i < buf.length; i++) {
      for (let h = 1; h <= 5 && h * freq < sampleRate / 2; h++) {
        buf[i] += (0.05 / h) * Math.sin((2 * Math.PI * h * freq * i) / sampleRate);
      }
    }
    return buf;
  };

  test("names every key from A0 to C8 within 3 cents", () => {
    for (const sampleRate of [44100, 48000]) {
      for (let midi = 21; midi <= 108; midi++) {
        const { freq, clarity } = autoCorrelate(tone(noteToFreq(midi), sampleRate), sampleRate);
        expect(clarity).toBeGreaterThanOrEqual(CLARITY_MIN);
        expect(Math.abs(1200 * Math.log2(freq / noteToFreq(midi)))).toBeLessThan(3);
      }
    }
  });

  test("quiet mains hum is not a note", () => {
    const hum = tone(50, 48000).map((v) => v * 0.08);
    expect(autoCorrelate(hum, 48000).freq).toBe(-1);
  });
});
