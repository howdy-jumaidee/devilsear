import { describe, expect, test } from "bun:test";
import { noteToFreq } from "../lib/audio-engine";
import {
  createListenerCore,
  type AudioSource,
  type ChordReading,
  type HeldNote,
} from "./use-listener";

const SAMPLE_RATE = 44100;
const FFT_SIZE = 8192;

function sineBuffer(freq: number, amp = 0.5): Float32Array {
  const buf = new Float32Array(FFT_SIZE);
  for (let i = 0; i < buf.length; i++) {
    buf[i] = amp * Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE);
  }
  return buf;
}

function silentBuffer(): Float32Array {
  return new Float32Array(FFT_SIZE);
}

function chordSpectrum(freqs: number[]): Float32Array {
  const spec = new Float32Array(FFT_SIZE / 2).fill(-120);
  for (const f of freqs) {
    const bin = Math.round((f * FFT_SIZE) / SAMPLE_RATE);
    if (bin >= 0 && bin < spec.length) spec[bin] = -6;
  }
  return spec;
}

function makeSource(timeBuf: Float32Array, freqBuf?: Float32Array): AudioSource {
  return {
    sampleRate: SAMPLE_RATE,
    fftSize: FFT_SIZE,
    getTimeDomain: () => timeBuf,
    getFrequencyData: () => freqBuf ?? new Float32Array(FFT_SIZE / 2).fill(-120),
  };
}

describe("createListenerCore: mode switching", () => {
  test("switching from note to chord while running resets pitch, hold, heldNote once", () => {
    const pitchEvents: number[] = [];
    const heldEvents: (HeldNote | null)[] = [];
    const chordEvents: (ChordReading | null)[] = [];
    const core = createListenerCore(
      "note",
      (n) => heldEvents.push(n),
      (c) => chordEvents.push(c),
      () => {},
    );
    core.pitchStore.subscribe((p) => pitchEvents.push(p));
    core.resume(1000);

    const a4 = makeSource(sineBuffer(440));
    for (let i = 0; i < 10; i++) core.step(a4, "note", 1000 + i * 16);

    expect(core.pitchStore.get()).toBeGreaterThan(430);
    expect(core.getHold().midi).toBe(69);
    expect(heldEvents).toHaveLength(1);
    expect(heldEvents[0]?.midi).toBe(69);

    const pitchCountBefore = pitchEvents.length;
    const heldCountBefore = heldEvents.length;
    const chordCountBefore = chordEvents.length;

    expect(core.syncMode("chord", true)).toBe(true);

    expect(core.pitchStore.get()).toBe(-1);
    expect(pitchEvents).toHaveLength(pitchCountBefore + 1);
    expect(pitchEvents.at(-1)).toBe(-1);
    expect(core.getHold()).toEqual({ midi: -1, freq: -1, startTs: 0 });
    expect(heldEvents).toHaveLength(heldCountBefore + 1);
    expect(heldEvents.at(-1)).toBeNull();
    expect(chordEvents).toHaveLength(chordCountBefore + 1);
    expect(chordEvents.at(-1)).toBeNull();
    expect(core.getChroma().every((v) => v === 0)).toBe(true);

    // Running frames in chord mode must not keep resetting pitch or held note.
    const cMaj = makeSource(sineBuffer(261.63, 0.2), chordSpectrum([261.63, 329.63, 392.0]));
    for (let i = 0; i < 20; i++) core.step(cMaj, "chord", 1200 + i * 16);

    expect(pitchEvents).toHaveLength(pitchCountBefore + 1);
    expect(heldEvents).toHaveLength(heldCountBefore + 1);
    expect(chordEvents.at(-1)?.label).toBe("C");
  });

  test("switching from chord to tuner while running clears chord, chroma and notifies pitch", () => {
    const pitchEvents: number[] = [];
    const chordEvents: (ChordReading | null)[] = [];
    const core = createListenerCore(
      "chord",
      () => {},
      (c) => chordEvents.push(c),
      () => {},
    );
    core.pitchStore.subscribe((p) => pitchEvents.push(p));
    core.resume(1000);

    const cMaj = makeSource(sineBuffer(261.63, 0.2), chordSpectrum([261.63, 329.63, 392.0]));
    for (let i = 0; i < 5; i++) core.step(cMaj, "chord", 1000 + i * 16);

    expect(chordEvents.at(-1)?.label).toBe("C");
    expect(core.getChroma().some((v) => v > 0)).toBe(true);

    expect(core.syncMode("tuner", true)).toBe(true);

    expect(chordEvents.at(-1)).toBeNull();
    expect(core.getChroma().every((v) => v === 0)).toBe(true);
    expect(core.pitchStore.get()).toBe(-1);
    expect(pitchEvents).toEqual([-1]);

    // Switching back to chord starts with clean chroma (G major without C residue).
    expect(core.syncMode("chord", true)).toBe(true);
    const gMaj = makeSource(sineBuffer(196.0, 0.2), chordSpectrum([196.0, 246.94, 293.66]));
    core.step(gMaj, "chord", 1200);
    expect(chordEvents.at(-1)?.label).toBe("G");
  });

  test("switching mode while stopped does not emit resets or trigger on start", () => {
    const pitchEvents: number[] = [];
    const heldEvents: (HeldNote | null)[] = [];
    const chordEvents: (ChordReading | null)[] = [];
    const core = createListenerCore(
      "tuner",
      (n) => heldEvents.push(n),
      (c) => chordEvents.push(c),
      () => {},
    );
    core.pitchStore.subscribe((p) => pitchEvents.push(p));

    expect(core.syncMode("note", false)).toBe(true);
    expect(core.syncMode("chord", false)).toBe(true);
    expect(core.syncMode("chord", true)).toBe(false);

    expect(pitchEvents).toHaveLength(0);
    expect(heldEvents).toHaveLength(0);
    expect(chordEvents).toHaveLength(0);
  });

  test("returning to note mode after a mode switch lets the same note lock again", () => {
    const heldEvents: (HeldNote | null)[] = [];
    const core = createListenerCore(
      "note",
      (n) => heldEvents.push(n),
      () => {},
      () => {},
    );
    core.resume(1000);

    const a4 = makeSource(sineBuffer(440));
    for (let i = 0; i < 10; i++) core.step(a4, "note", 1000 + i * 16);
    expect(heldEvents).toHaveLength(1);
    expect(heldEvents[0]?.midi).toBe(69);

    core.syncMode("tuner", true);
    expect(heldEvents.at(-1)).toBeNull();

    core.syncMode("note", true);
    core.resume(2000);
    for (let i = 0; i < 10; i++) core.step(a4, "note", 2000 + i * 16);
    expect(heldEvents.at(-1)?.midi).toBe(69);
  });
});

describe("createListenerCore: held note deduplication", () => {
  test("steady note emits heldNote only once across 120 frames after HOLD_LOCK_MS", () => {
    const heldEvents: (HeldNote | null)[] = [];
    const core = createListenerCore(
      "note",
      (n) => heldEvents.push(n),
      () => {},
      () => {},
    );
    core.resume(1000);

    const a4 = makeSource(sineBuffer(440));
    // Frames before 100ms lock time must not emit.
    for (let i = 0; i < 6; i++) core.step(a4, "note", 1000 + i * 16); // up to 1080ms
    expect(heldEvents).toHaveLength(0);

    // Run 120 more frames (~2 seconds) of steady A4.
    for (let i = 6; i < 126; i++) core.step(a4, "note", 1000 + i * 16);

    expect(heldEvents).toHaveLength(1);
    expect(heldEvents[0]?.midi).toBe(69);
    expect(Math.abs((heldEvents[0]?.freq ?? 0) - 440)).toBeLessThan(1);
  });

  test("vibrato within 1 Hz of the last emitted frequency does not re-emit", () => {
    const heldEvents: (HeldNote | null)[] = [];
    const core = createListenerCore(
      "note",
      (n) => heldEvents.push(n),
      () => {},
      () => {},
    );
    core.resume(1000);

    const a4 = makeSource(sineBuffer(440));
    for (let i = 0; i < 10; i++) core.step(a4, "note", 1000 + i * 16);
    expect(heldEvents).toHaveLength(1);

    const low = makeSource(sineBuffer(439.4));
    const high = makeSource(sineBuffer(440.6));
    for (let i = 10; i < 70; i++) {
      core.step(i % 2 === 0 ? low : high, "note", 1000 + i * 16);
    }

    expect(heldEvents).toHaveLength(1);
  });

  test("frequency drift > 1 Hz emits again, and each update moves > 1 Hz", () => {
    const heldEvents: (HeldNote | null)[] = [];
    const core = createListenerCore(
      "note",
      (n) => heldEvents.push(n),
      () => {},
      () => {},
    );
    core.resume(1000);

    const a4 = makeSource(sineBuffer(440));
    for (let i = 0; i < 10; i++) core.step(a4, "note", 1000 + i * 16);
    expect(heldEvents).toHaveLength(1);

    // Bend within +-0.6 semitones (~15 Hz at 440 Hz) to 444 Hz so midi stays 69.
    const bent = makeSource(sineBuffer(444));
    for (let i = 10; i < 80; i++) core.step(bent, "note", 1000 + i * 16);

    expect(heldEvents.length).toBeGreaterThan(1);
    expect(heldEvents.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < heldEvents.length; i++) {
      const prev = heldEvents[i - 1]!;
      const curr = heldEvents[i]!;
      expect(curr.midi).toBe(69);
      expect(Math.abs(curr.freq - prev.freq)).toBeGreaterThan(1);
    }
  });

  test("midi change emits once after lock, and silence release clears once", () => {
    const heldEvents: (HeldNote | null)[] = [];
    const core = createListenerCore(
      "note",
      (n) => heldEvents.push(n),
      () => {},
      () => {},
    );
    core.resume(1000);

    const a4 = makeSource(sineBuffer(noteToFreq(69)));
    for (let i = 0; i < 15; i++) core.step(a4, "note", 1000 + i * 16);
    expect(heldEvents).toHaveLength(1);
    expect(heldEvents[0]?.midi).toBe(69);

    // Brief silence drops smoothedPitch before the next note is played.
    const silence = makeSource(silentBuffer());
    core.step(silence, "note", 1256);

    const b4 = makeSource(sineBuffer(noteToFreq(71)));
    let t = 1272;
    for (let i = 0; i < 15; i++) {
      t += 16;
      core.step(b4, "note", t);
    }
    expect(heldEvents).toHaveLength(2);
    expect(heldEvents[1]?.midi).toBe(71);

    // Hold B4 steady for 40 more frames: no extra updates.
    for (let i = 0; i < 40; i++) {
      t += 16;
      core.step(b4, "note", t);
    }
    expect(heldEvents).toHaveLength(2);

    // Silence > 2000ms releases heldNote once (not on every silent frame).
    const lastSignal = t;
    core.step(silence, "note", lastSignal + 1900);
    expect(heldEvents).toHaveLength(2);

    core.step(silence, "note", lastSignal + 2100);
    core.step(silence, "note", lastSignal + 2200);
    core.step(silence, "note", lastSignal + 2300);
    expect(heldEvents).toHaveLength(3);
    expect(heldEvents[2]).toBeNull();

    // Playing B4 again locks and emits again.
    const restartAt = lastSignal + 2500;
    for (let i = 0; i < 15; i++) core.step(b4, "note", restartAt + i * 16);
    expect(heldEvents).toHaveLength(4);
    expect(heldEvents[3]?.midi).toBe(71);
  });
});

describe("createListenerCore: note to note without a pause", () => {
  // DE-28 lead: the smoothed pitch glides through the semitones between two
  // notes. The held name must follow the held frequency, not the semitone
  // the glide happened to pass when the hold started.
  for (const [from, to] of [
    [69, 72],
    [72, 69],
    [64, 67],
    [67, 71],
    [57, 62],
  ] as const) {
    test(`straight from ${from} to ${to} ends on ${to}`, () => {
      const heldEvents: (HeldNote | null)[] = [];
      const core = createListenerCore(
        "note",
        (n) => heldEvents.push(n),
        () => {},
        () => {},
      );
      core.resume(1000);
      let t = 1000;
      const first = makeSource(sineBuffer(noteToFreq(from)));
      for (let i = 0; i < 40; i++) core.step(first, "note", (t += 16));
      expect(heldEvents.at(-1)?.midi).toBe(from);

      const second = makeSource(sineBuffer(noteToFreq(to)));
      for (let i = 0; i < 120; i++) core.step(second, "note", (t += 16));
      expect(heldEvents.at(-1)?.midi).toBe(to);
    });
  }
});

describe("createListenerCore: concert pitch", () => {
  test("note mode at 450 names a real 450 Hz as A4 and holds the real frequency", () => {
    const heldEvents: (HeldNote | null)[] = [];
    const core = createListenerCore(
      "note",
      (n) => heldEvents.push(n),
      () => {},
      () => {},
    );
    core.resume(1000);

    // A4 played at concert pitch 450 is a real 450 Hz. The engine counts in
    // A440, so the step scales it before naming the note.
    const a4 = makeSource(sineBuffer(450));
    for (let i = 0; i < 10; i++) core.step(a4, "note", 1000 + i * 16, false, 450);

    expect(heldEvents).toHaveLength(1);
    expect(heldEvents[0]?.midi).toBe(69);
    // The held frequency stays the real one, for the Hz on screen.
    expect(Math.abs((heldEvents[0]?.freq ?? 0) - 450)).toBeLessThan(2);
  });

  test("chord mode at 450 finds C major played at concert pitch 450", () => {
    const chordEvents: (ChordReading | null)[] = [];
    const core = createListenerCore(
      "chord",
      () => {},
      (c) => chordEvents.push(c),
      () => {},
    );
    core.resume(1000);

    // C major played at concert pitch 450: every note is 450/440 times its
    // A440 frequency. The step scales the sample rate it hands to
    // computeChroma, so every bin lands on the right pitch class.
    const ratio = 450 / 440;
    const cMaj = makeSource(
      sineBuffer(261.63 * ratio, 0.2),
      chordSpectrum([261.63 * ratio, 329.63 * ratio, 392.0 * ratio]),
    );
    for (let i = 0; i < 20; i++) core.step(cMaj, "chord", 1000 + i * 16, false, 450);

    expect(chordEvents.at(-1)?.label).toBe("C");
  });

  test("at the default 440 nothing changes", () => {
    const heldEvents: (HeldNote | null)[] = [];
    const core = createListenerCore(
      "note",
      (n) => heldEvents.push(n),
      () => {},
      () => {},
    );
    core.resume(1000);

    const a4 = makeSource(sineBuffer(440));
    for (let i = 0; i < 10; i++) core.step(a4, "note", 1000 + i * 16);

    expect(heldEvents).toHaveLength(1);
    expect(heldEvents[0]?.midi).toBe(69);
  });
});

describe("createListenerCore: the app's own reference tone", () => {
  // The same mix as playReferenceTone: a sine plus a quarter level triangle
  // one octave up. Heard through the mic it is a perfect reading of a string
  // nobody played.
  function referenceBuffer(freq: number, amp = 0.05): Float32Array {
    const buf = new Float32Array(FFT_SIZE);
    for (let i = 0; i < buf.length; i++) {
      const phase = (2 * Math.PI * freq * i) / SAMPLE_RATE;
      const triangle = (2 / Math.PI) * Math.asin(Math.sin(2 * phase));
      buf[i] = amp * (Math.sin(phase) + 0.25 * triangle);
    }
    return buf;
  }

  function makeCore(mode: "tuner" | "note", held: (HeldNote | null)[] = []) {
    const core = createListenerCore(
      mode,
      (n) => held.push(n),
      () => {},
      () => {},
    );
    core.resume(1000);
    return core;
  }

  test("without the guard the tone reads as a string in tune", () => {
    const core = makeCore("tuner");
    core.step(makeSource(referenceBuffer(110)), "tuner", 1016);
    expect(Math.abs(1200 * Math.log2(core.pitchStore.get() / 110))).toBeLessThan(5);
  });

  test("while the tone rings the tuner shows nothing, then hears the string again", () => {
    const core = makeCore("tuner");
    const string = makeSource(sineBuffer(108));
    core.step(string, "tuner", 1016);
    expect(core.pitchStore.get()).toBeGreaterThan(0);

    const tone = makeSource(referenceBuffer(110));
    for (let t = 1032; t < 2200; t += 16) {
      core.step(tone, "tuner", t, true);
      expect(core.pitchStore.get()).toBe(-1);
    }

    core.step(string, "tuner", 2216);
    expect(Math.abs(core.pitchStore.get() - 108)).toBeLessThan(0.5);
  });

  test("a held note stays while the tone rings and is not replaced by it", () => {
    const held: (HeldNote | null)[] = [];
    const core = makeCore("note", held);
    let t = 1000;
    for (let i = 0; i < 20; i++) core.step(makeSource(sineBuffer(440)), "note", (t += 16));
    const before = held.length;
    for (let i = 0; i < 150; i++) {
      core.step(makeSource(referenceBuffer(110)), "note", (t += 16), true);
    }
    expect(held).toHaveLength(before);
    expect(held.at(-1)?.midi).toBe(69);
  });
});
