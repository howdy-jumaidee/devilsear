import { describe, expect, test } from "bun:test";
import { referenceFrequency } from "./reference-tone";

describe("referenceFrequency", () => {
  test("A2 (midi 45) is 110 Hz within 0.01", () => {
    expect(Math.abs(referenceFrequency(45) - 110)).toBeLessThanOrEqual(0.01);
  });

  test("E2 (midi 40) is 82.41 Hz within 0.01", () => {
    expect(Math.abs(referenceFrequency(40) - 82.41)).toBeLessThanOrEqual(0.01);
  });

  test("the default concert pitch is still 440", () => {
    expect(referenceFrequency(69)).toBe(440);
  });

  test("at concert pitch 442, A4 (midi 69) is 442 Hz", () => {
    expect(Math.abs(referenceFrequency(69, 442) - 442)).toBeLessThanOrEqual(0.01);
  });

  test("at concert pitch 442, A2 (midi 45) is 110.5 Hz", () => {
    expect(Math.abs(referenceFrequency(45, 442) - 110.5)).toBeLessThanOrEqual(0.01);
  });
});
