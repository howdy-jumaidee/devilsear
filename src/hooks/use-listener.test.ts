import { describe, expect, test } from "bun:test";
import { CHORD_CONFIDENCE_THRESHOLD } from "../components/chord-card";
import { ringing, type SimulatedString } from "../../scripts/score/simulate";
import { noteToFreq } from "../lib/audio-engine";
import { readChord } from "../lib/chord-model";
import { hear } from "../lib/hear";
import {
  createListenerCore,
  isMainsHum,
  jobFor,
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

function makeSource(timeBuf: Float32Array, freqBuf?: Float32Array): AudioSource {
  return {
    sampleRate: SAMPLE_RATE,
    fftSize: FFT_SIZE,
    getTimeDomain: () => timeBuf,
    getFrequencyData: () => freqBuf ?? new Float32Array(FFT_SIZE / 2).fill(-120),
  };
}

// Strummed chords as midi numbers.
const C = [48, 55, 60, 64, 67];
const G = [43, 50, 55, 59, 62];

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

    // Running frames in chord mode must not keep resetting pitch or held note.
    const cMaj = ringing(C);
    for (let i = 0; i < 20; i++) core.step(cMaj, "chord", 1200 + i * 16);

    expect(pitchEvents).toHaveLength(pitchCountBefore + 1);
    expect(heldEvents).toHaveLength(heldCountBefore + 1);
    expect(chordEvents.at(-1)?.label).toBe("C");
  });

  test("switching from chord to tuner while running clears the chord and notifies pitch", () => {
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

    const cMaj = ringing(C);
    for (let i = 0; i < 5; i++) core.step(cMaj, "chord", 1000 + i * 16);

    expect(chordEvents.at(-1)?.label).toBe("C");

    expect(core.syncMode("tuner", true)).toBe(true);

    expect(chordEvents.at(-1)).toBeNull();
    expect(core.pitchStore.get()).toBe(-1);
    expect(pitchEvents).toEqual([-1]);

    // Switching back to chord starts clean (G major without C residue).
    // Step past the strum settle window (DE-25) before reading the settled chord.
    expect(core.syncMode("chord", true)).toBe(true);
    const gMaj = ringing(G);
    for (let i = 0; i < 6; i++) core.step(gMaj, "chord", 1200 + i * 16);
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

function humBuffer(freq: number): Float32Array {
  const buf = new Float32Array(FFT_SIZE);
  for (let i = 0; i < buf.length; i++) {
    for (let h = 1; h <= 6; h++) {
      buf[i] += (0.3 / h) * Math.sin((2 * Math.PI * freq * h * i) / SAMPLE_RATE);
    }
  }
  return buf;
}

describe("createListenerCore: mains hum", () => {
  test("50 and 60 Hz and twice that are hum, the notes next to them are not", () => {
    for (const hz of [50, 60, 100, 120, 50.1, 59.9]) expect(isMainsHum(hz)).toBe(true);
    for (const midi of [31, 34, 35, 43, 46, 47]) expect(isMainsHum(noteToFreq(midi))).toBe(false);
  });

  test("a steady 50 Hz hum never shows as a note, a low G string does", () => {
    const heard = (freq: number) => {
      const held: (HeldNote | null)[] = [];
      const core = createListenerCore(
        "note",
        (n) => held.push(n),
        () => {},
        () => {},
      );
      core.resume(1000);
      const source = makeSource(humBuffer(freq));
      for (let i = 0; i < 120; i++) core.step(source, "note", 1000 + i * 16);
      return held;
    };
    expect(heard(50)).toHaveLength(0);
    expect(heard(noteToFreq(31))[0]?.midi).toBe(31);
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
    // chordFeatures, so every bin lands on the right pitch class.
    const cMaj = ringing(C, SAMPLE_RATE, 450);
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

describe("createListenerCore: chord settling, transitions, doubt and frame rate", () => {
  function shownLabel(c: ChordReading | null): string | null {
    return c && c.confidence >= CHORD_CONFIDENCE_THRESHOLD ? c.label : null;
  }

  test("shows no chord name in the first moments of a strum, then names it soon after", () => {
    const events: { t: number; chord: ChordReading | null }[] = [];
    let curT = 1000;
    const core = createListenerCore(
      "chord",
      () => {},
      (c) => events.push({ t: curT, chord: c }),
      () => {},
    );
    core.resume(1000);

    const cMaj = ringing(C);
    // First 48 ms of the strum must not name a chord.
    for (let i = 0; i < 4; i++) {
      curT = 1000 + i * 16;
      core.step(cMaj, "chord", curT);
    }
    expect(events.some((e) => shownLabel(e.chord) !== null)).toBe(false);

    // Soon after settling, C major appears with confidence.
    for (let i = 4; i < 15; i++) {
      curT = 1000 + i * 16;
      core.step(cMaj, "chord", curT);
    }
    const firstConfident = events.find((e) => shownLabel(e.chord) !== null);
    expect(firstConfident?.chord?.label).toBe("C");
    expect((firstConfident?.t ?? Infinity) - 1000).toBeLessThanOrEqual(150);
  });

  test("changing from C to G drops C promptly and never shows a third chord name", () => {
    const shownHistory: { t: number; label: string | null }[] = [];
    let lastShown: string | null = null;
    let curT = 1000;
    const core = createListenerCore(
      "chord",
      () => {},
      (c) => {
        const next = shownLabel(c);
        if (next !== lastShown) {
          lastShown = next;
          shownHistory.push({ t: curT, label: next });
        }
      },
      () => {},
    );
    core.resume(1000);

    const cMaj = ringing(C);
    const blendCG = ringing([...G, ...C.map((midi): SimulatedString => [midi, 0.3])]);
    const gMaj = ringing(G);

    // Ring C major cleanly.
    for (let i = 0; i < 20; i++) {
      curT = 1000 + i * 16;
      core.step(cMaj, "chord", curT);
    }
    expect(lastShown).toBe("C");

    // Brief blended window as G enters on top of ringing C, then clean G.
    const switchAt = curT + 16;
    for (let i = 0; i < 4; i++) {
      curT = switchAt + i * 16;
      core.step(blendCG, "chord", curT);
    }
    for (let i = 4; i < 25; i++) {
      curT = switchAt + i * 16;
      core.step(gMaj, "chord", curT);
    }

    const names = shownHistory.map((e) => e.label).filter((l): l is string => l !== null);
    expect(names).toEqual(["C", "G"]);
    // The old name has to go promptly when G arrives.
    const next = shownHistory.find((e) => e.t >= switchAt);
    expect((next?.t ?? Infinity) - switchAt).toBeLessThan(250);
  });

  // Plays spectra in turn and returns each shown name with its time.
  function shownNames(parts: [SimulatedString[], number][]) {
    const shown: { t: number; label: string }[] = [];
    let last: string | null = null;
    let t = 0;
    const core = createListenerCore(
      "chord",
      () => {},
      (c) => {
        const next = shownLabel(c);
        if (next !== null && next !== last) shown.push({ t, label: next });
        last = next;
      },
      () => {},
    );
    core.resume(1000);
    for (const [strings, ms] of parts) {
      const src = ringing(strings);
      for (const end = t + ms; t < end; t += 16) core.step(src, "chord", 1000 + t);
    }
    return shown;
  }
  const C5 = [48, 55, 60];

  test("names a maj7, and a power chord only after waiting for a third", () => {
    expect(shownNames([[[48, 55, 59, 64, 67], 600]]).map((s) => s.label)).toEqual(["Cmaj7"]);

    const power = shownNames([[C5, 600]]);
    expect(power.map((s) => s.label)).toEqual(["C5"]);
    expect(power[0].t).toBeGreaterThanOrEqual(200);

    // The third arrives late in a slow strum: C5 must never flash by.
    expect(
      shownNames([
        [C5, 130],
        [C, 500],
      ]).map((s) => s.label),
    ).toEqual(["C"]);
  });

  test("a ringing major chord does not turn into a power chord as its third fades", () => {
    expect(
      shownNames([
        [C, 400],
        [C5, 800],
      ]).map((s) => s.label),
    ).toEqual(["C"]);
  });

  test("steady chord does not flicker between a name and Not sure on small confidence dips", () => {
    const shownChanges: (string | null)[] = [];
    let lastShown: string | null = null;
    const core = createListenerCore(
      "chord",
      () => {},
      (c) => {
        const next = shownLabel(c);
        if (next !== lastShown) {
          lastShown = next;
          shownChanges.push(next);
        }
      },
      () => {},
    );
    core.resume(1000);

    // Clean C major puts confidence well above threshold.
    const strongC = ringing(C);
    // A quiet D# next to the E makes the model less sure. How quiet depends on
    // the trained weights, so look for the level that lands just below
    // CHORD_CONFIDENCE_THRESHOLD.
    const dippedC = Array.from({ length: 60 }, (_, i) => ringing([...C, [63, 0.1 + i / 150]])).find(
      (source) => {
        const job = jobFor(source, "chord", 440);
        const scores = job && hear(job).scores;
        const guess = scores && readChord(scores);
        const below = CHORD_CONFIDENCE_THRESHOLD - (guess?.confidence ?? 0);
        return guess?.label === "C" && below > 0.01 && below < 0.07;
      },
    );
    if (!dippedC) throw new Error("no level lands just below the threshold");

    // Starting cold on the dipped chord must not show a confident name.
    const coldEvents: (ChordReading | null)[] = [];
    const coldCore = createListenerCore(
      "chord",
      () => {},
      (c) => coldEvents.push(c),
      () => {},
    );
    coldCore.resume(1000);
    for (let i = 0; i < 20; i++) coldCore.step(dippedC, "chord", 1000 + i * 16);
    expect(coldEvents.some((c) => shownLabel(c) !== null)).toBe(false);

    let t = 1000;
    for (let i = 0; i < 15; i++) core.step(strongC, "chord", (t += 16));
    expect(lastShown).toBe("C");
    const changesAfterLock = shownChanges.length;

    // Dip into the hysteresis band continuously and alternate back up: C stays
    // steady without flickering to Not sure.
    for (let i = 0; i < 30; i++) core.step(dippedC, "chord", (t += 16));
    for (let i = 0; i < 20; i++) {
      core.step(i % 2 === 0 ? dippedC : strongC, "chord", (t += 16));
    }
    expect(shownChanges).toHaveLength(changesAfterLock);
    expect(lastShown).toBe("C");

    // Muting the strings clears the name after CHORD_CLEAR_MS (1500 ms).
    const silence = makeSource(silentBuffer());
    core.step(silence, "chord", t + 1600);
    expect(lastShown).toBeNull();
  });

  test("30 fps and 120 fps give the same answer at about the same time", () => {
    const runAtFps = (fps: number) => {
      const stepMs = 1000 / fps;
      const shownEvents: { t: number; label: string }[] = [];
      let lastShown: string | null = null;
      let curT = 0;
      const core = createListenerCore(
        "chord",
        () => {},
        (c) => {
          const next = shownLabel(c);
          if (next !== lastShown) {
            lastShown = next;
            if (next !== null) shownEvents.push({ t: curT, label: next });
          }
        },
        () => {},
      );
      core.resume(1000);

      const cMaj = ringing(C);
      const gMaj = ringing(G);

      for (let frame = 0; frame * stepMs <= 800; frame++) {
        curT = frame * stepMs;
        core.step(curT < 400 ? cMaj : gMaj, "chord", 1000 + curT);
      }
      return shownEvents;
    };

    const at30 = runAtFps(30);
    const at120 = runAtFps(120);

    expect(at30.map((e) => e.label)).toEqual(["C", "G"]);
    expect(at120.map((e) => e.label)).toEqual(["C", "G"]);
    expect(Math.abs(at30[0].t - at120[0].t)).toBeLessThanOrEqual(40);
    expect(Math.abs(at30[1].t - at120[1].t)).toBeLessThanOrEqual(40);
  });
});

describe("createListenerCore: the bass note after the slash", () => {
  function shownBass(parts: [number[], number][]) {
    const shown: string[] = [];
    let t = 1000;
    const core = createListenerCore(
      "chord",
      () => {},
      (c) => {
        if (c && c.confidence >= CHORD_CONFIDENCE_THRESHOLD) shown.push(`${c.label}/${c.bass}`);
      },
      () => {},
    );
    core.resume(t);
    for (const [strings, ms] of parts) {
      const src = ringing(strings);
      for (const end = t + ms; t < end; t += 16) core.step(src, "chord", t);
    }
    return shown;
  }
  const C_OVER_G = [43, 48, 52, 55, 60];
  const C_CLOSE = [48, 52, 55, 60];

  test("comes up once it has been steady for a moment", () => {
    expect(shownBass([[C_OVER_G, 600]])).toEqual(["C/null", "C/G"]);
  });

  test("a short wobble in the bass does not change the name", () => {
    expect(
      shownBass([
        [C_CLOSE, 500],
        [C_OVER_G, 48],
        [C_CLOSE, 500],
      ]),
    ).toEqual(["C/null"]);
  });
});

describe("createListenerCore: going from one note to the next (DE-28)", () => {
  const namesFor = (freqs: number[]) => {
    const names: number[] = [];
    const core = createListenerCore(
      "note",
      (n) => n && names.at(-1) !== n.midi && names.push(n.midi),
      () => {},
      () => {},
    );
    core.resume(1000);
    freqs.forEach((f, i) => core.step(makeSource(sineBuffer(f)), "note", 1000 + i * 16.7));
    return names;
  };
  const frames = (f: number, n: number) => new Array<number>(n).fill(f);

  test("names only the two notes, not the semitones between them", () => {
    expect(namesFor([...frames(noteToFreq(45), 30), ...frames(noteToFreq(57), 30)])).toEqual([
      45, 57,
    ]);
    expect(namesFor([...frames(noteToFreq(64), 30), ...frames(noteToFreq(59), 30)])).toEqual([
      64, 59,
    ]);
  });

  test("one stray frame does not change the note", () => {
    const freqs = frames(noteToFreq(45), 40);
    freqs[20] = noteToFreq(57);
    expect(namesFor(freqs)).toEqual([45]);
  });
});
