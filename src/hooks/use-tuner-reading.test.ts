import { describe, expect, test } from "bun:test";
import { noteToFreq } from "../lib/audio-engine";
import { PRESETS } from "../lib/presets";
import { bandFor, createTunerTracker, type TunerCoarse, type TunerFine } from "./use-tuner-reading";

const standard = PRESETS.find((p) => p.id === "standard")!;
const dropD = PRESETS.find((p) => p.id === "dropd")!;
const dadgad = PRESETS.find((p) => p.id === "dadgad")!;
const chroma = PRESETS.find((p) => p.id === "chroma")!;

function freqAtCents(midi: number, cents: number): number {
  return noteToFreq(midi) * Math.pow(2, cents / 1200);
}

describe("bandFor", () => {
  test("classifies every boundary identically to the status words", () => {
    expect(bandFor(-50)).toBe("flat");
    expect(bandFor(-16)).toBe("flat");
    expect(bandFor(-15)).toBe("little-flat");
    expect(bandFor(-4)).toBe("little-flat");
    expect(bandFor(-3)).toBe("in");
    expect(bandFor(0)).toBe("in");
    expect(bandFor(3)).toBe("in");
    expect(bandFor(4)).toBe("little-sharp");
    expect(bandFor(15)).toBe("little-sharp");
    expect(bandFor(16)).toBe("sharp");
    expect(bandFor(50)).toBe("sharp");
  });
});

describe("the in tune window (DE-27)", () => {
  test("turns green within 3 cents and lets go only past 5", () => {
    expect(bandFor(5, true)).toBe("in");
    expect(bandFor(-5, true)).toBe("in");
    expect(bandFor(6, true)).toBe("little-sharp");
    expect(bandFor(-6, true)).toBe("little-flat");
  });

  test("a held string that wavers around the edge does not blink", () => {
    const states: string[] = [];
    const tracker = createTunerTracker(standard, (next) => states.push(next.state));
    for (let i = 0; i < 300; i++) tracker.update(freqAtCents(45, 3 + Math.sin(i * 0.3) * 1.5));
    expect(states.filter((s) => s === "in")).toHaveLength(1);
    expect(states.at(-1)).toBe("in");
  });

  test("green on one string does not widen the window for the next", () => {
    const events: TunerCoarse[] = [];
    const tracker = createTunerTracker(standard, (next) => events.push(next));
    for (let i = 0; i < 10; i++) tracker.update(freqAtCents(45, 0));
    tracker.update(freqAtCents(50, 5));
    expect(events.at(-1)).toMatchObject({ targetMidi: 50, state: "off", band: "little-sharp" });
  });
});

describe("createTunerTracker", () => {
  test("held slightly flat note causes zero coarse updates after settling", () => {
    const coarseEvents: TunerCoarse[] = [];
    const fineEvents: TunerFine[] = [];
    const tracker = createTunerTracker(standard, (next) => coarseEvents.push(next));
    tracker.fineStore.subscribe((next) => fineEvents.push(next));

    // 300 frames of an A2 (midi 45) fluctuating between -14 and -8 cents.
    for (let i = 0; i < 300; i++) {
      const cents = -11 + Math.sin(i * 0.2) * 3;
      tracker.update(freqAtCents(45, cents));
    }

    expect(coarseEvents).toHaveLength(1);
    expect(coarseEvents[0]).toEqual({
      state: "off",
      name: "A",
      octave: 2,
      targetMidi: 45,
      band: "little-flat",
    });
    expect(fineEvents.length).toBeGreaterThan(250);
    expect(tracker.fineStore.get().cents).toBeGreaterThanOrEqual(-14);
    expect(tracker.fineStore.get().cents).toBeLessThanOrEqual(-8);
  });

  test("emits coarse updates only when band, state, or target changes", () => {
    const coarseEvents: TunerCoarse[] = [];
    const tracker = createTunerTracker(standard, (next) => coarseEvents.push(next));

    // Fill the median at -20 cents (flat)
    for (let i = 0; i < 7; i++) tracker.update(freqAtCents(45, -20));
    // Move to -10 cents (little-flat)
    for (let i = 0; i < 7; i++) tracker.update(freqAtCents(45, -10));
    // Move to -2 cents (in tune)
    for (let i = 0; i < 7; i++) tracker.update(freqAtCents(45, -2));
    // Stay in tune at +3 cents (still in tune -> no new coarse event)
    for (let i = 0; i < 7; i++) tracker.update(freqAtCents(45, 3));
    // Move to +10 cents (little-sharp)
    for (let i = 0; i < 7; i++) tracker.update(freqAtCents(45, 10));
    // Move to +25 cents (sharp)
    for (let i = 0; i < 7; i++) tracker.update(freqAtCents(45, 25));
    // Drop signal -> idle
    tracker.update(-1);
    // Repeated silence -> no extra coarse event
    tracker.update(-1);

    expect(coarseEvents.map((e) => `${e.state}:${e.band}`)).toEqual([
      "off:flat",
      "off:little-flat",
      "in:in",
      "off:little-sharp",
      "off:sharp",
      "idle:null",
    ]);
    expect(tracker.fineStore.get()).toEqual({ cents: null, hz: null });
  });

  test("rejects a single-frame outlier via running median", () => {
    const tracker = createTunerTracker(standard, () => {});

    tracker.update(freqAtCents(45, -10));
    tracker.update(freqAtCents(45, -10));
    tracker.update(freqAtCents(45, 40)); // single-frame spike

    expect(tracker.fineStore.get().cents).toBe(-10);
  });

  test("hysteresis holds the locked string until another is >1.5 semitones closer", () => {
    const coarseEvents: TunerCoarse[] = [];
    const tracker = createTunerTracker(standard, (next) => coarseEvents.push(next));

    // Lock onto low E (midi 40)
    tracker.update(noteToFreq(40));
    expect(coarseEvents.at(-1)?.targetMidi).toBe(40);

    // Midpoint between E2 (40) and A2 (45) is 42.5; 43.0 is 3.0 from E, 2.0 from A (diff 1.0 <= 1.5)
    tracker.update(noteToFreq(43));
    expect(coarseEvents.at(-1)?.targetMidi).toBe(40);

    // 44.0 is 4.0 from E, 1.0 from A (diff 3.0 > 1.5) -> switches to A2 (45)
    tracker.update(noteToFreq(44));
    expect(coarseEvents.at(-1)?.targetMidi).toBe(45);
  });

  test("preset change drops the lock and history", () => {
    const coarseEvents: TunerCoarse[] = [];
    const tracker = createTunerTracker(standard, (next) => coarseEvents.push(next));

    // Play D2 (midi 38): standard locks to E2 (40)
    tracker.update(noteToFreq(38));
    expect(coarseEvents.at(-1)?.targetMidi).toBe(40);

    // Switch to Drop D: D2 (38) is now an exact string
    expect(tracker.setPreset(dropD)).toBe(true);
    tracker.update(noteToFreq(38));
    expect(coarseEvents.at(-1)).toEqual({
      state: "in",
      name: "D",
      octave: 2,
      targetMidi: 38,
      band: "in",
    });

    // Switch to Chromatic: locks to detected midi directly
    expect(tracker.setPreset(chroma)).toBe(true);
    tracker.update(noteToFreq(69));
    expect(coarseEvents.at(-1)).toEqual({
      state: "in",
      name: "A",
      octave: 4,
      targetMidi: 69,
      band: "in",
    });
  });

  test("DADGAD: an A string 30 cents flat reads as A3 and flat, not the locked G", () => {
    const coarseEvents: TunerCoarse[] = [];
    const tracker = createTunerTracker(dadgad, (next) => coarseEvents.push(next));

    // Lock on G3 (midi 55).
    tracker.update(noteToFreq(55));
    expect(coarseEvents.at(-1)?.targetMidi).toBe(55);

    // A3 (midi 57) 30 cents flat. G and A are two semitones apart in DADGAD,
    // so the margin is one semitone and the reading switches to A. With the
    // old flat 1.5 semitone margin it would have stayed on G, sharp.
    const a3Flat = freqAtCents(57, -30);
    for (let i = 0; i < 5; i++) tracker.update(a3Flat);

    expect(coarseEvents.at(-1)).toEqual({
      state: "off",
      name: "A",
      octave: 3,
      targetMidi: 57,
      band: "flat",
    });
    expect(tracker.fineStore.get().cents).toBe(-30);
  });

  test("DADGAD: the G string stays G when it is 40 cents sharp", () => {
    const coarseEvents: TunerCoarse[] = [];
    const tracker = createTunerTracker(dadgad, (next) => coarseEvents.push(next));

    tracker.update(noteToFreq(55));
    expect(coarseEvents.at(-1)?.targetMidi).toBe(55);

    const g3Sharp = freqAtCents(55, 40);
    for (let i = 0; i < 5; i++) tracker.update(g3Sharp);

    expect(coarseEvents.at(-1)).toEqual({
      state: "off",
      name: "G",
      octave: 3,
      targetMidi: 55,
      band: "sharp",
    });
    expect(tracker.fineStore.get().cents).toBe(40);
  });

  test("at concert pitch 442, a real 442 Hz reads A4 in tune and 440 Hz reads about 8 cents flat", () => {
    const coarseEvents: TunerCoarse[] = [];
    const tracker = createTunerTracker(chroma, (next) => coarseEvents.push(next), 442);

    for (let i = 0; i < 7; i++) tracker.update(442);
    expect(coarseEvents.at(-1)).toEqual({
      state: "in",
      name: "A",
      octave: 4,
      targetMidi: 69,
      band: "in",
    });
    expect(tracker.fineStore.get().cents).toBe(0);
    // The Hz on screen stays the real frequency.
    expect(tracker.fineStore.get().hz).toBe(442);

    const flatEvents: TunerCoarse[] = [];
    const flatTracker = createTunerTracker(chroma, (next) => flatEvents.push(next), 442);
    for (let i = 0; i < 7; i++) flatTracker.update(440);
    expect(flatEvents.at(-1)).toEqual({
      state: "off",
      name: "A",
      octave: 4,
      targetMidi: 69,
      band: "little-flat",
    });
    expect(flatTracker.fineStore.get().cents).toBe(-8);
    expect(flatTracker.fineStore.get().hz).toBe(440);
  });

  test("changing A4 keeps the string lock", () => {
    const coarseEvents: TunerCoarse[] = [];
    const tracker = createTunerTracker(dadgad, (next) => coarseEvents.push(next));

    // Lock on G3 (55).
    tracker.update(noteToFreq(55));
    expect(coarseEvents.at(-1)?.targetMidi).toBe(55);

    expect(tracker.setA4(442)).toBe(true);
    expect(tracker.setA4(442)).toBe(false);

    // A3 80 cents flat at concert 442 sits closer to A (57) than to the
    // locked G (55), but within the one semitone margin, so the lock holds
    // and the reading stays G. The real frequency is scaled for 442.
    tracker.update(freqAtCents(57, -80) * (442 / 440));
    expect(coarseEvents.at(-1)?.targetMidi).toBe(55);
    expect(coarseEvents.at(-1)?.name).toBe("G");
  });

  test("changing A4 clears the median history", () => {
    const tracker = createTunerTracker(standard, () => {});

    // Lock on A2 (45) and fill the history with a sharp reading.
    for (let i = 0; i < 7; i++) tracker.update(freqAtCents(45, 30));
    expect(tracker.fineStore.get().cents).toBe(30);

    expect(tracker.setA4(442)).toBe(true);

    // One clean frame on the locked string at concert 442. If the old sharp
    // frames were still in the median, this would read +30, not 0.
    tracker.update(noteToFreq(45) * (442 / 440));
    expect(tracker.fineStore.get().cents).toBe(0);
  });

  test("setA4 clamps to the allowed range", () => {
    const coarseEvents: TunerCoarse[] = [];
    const tracker = createTunerTracker(chroma, (next) => coarseEvents.push(next));

    // 500 is clamped to 450, so a real 450 Hz reads A4 in tune.
    expect(tracker.setA4(500)).toBe(true);
    for (let i = 0; i < 7; i++) tracker.update(450);
    expect(coarseEvents.at(-1)).toEqual({
      state: "in",
      name: "A",
      octave: 4,
      targetMidi: 69,
      band: "in",
    });
    expect(tracker.fineStore.get().cents).toBe(0);
  });
});
