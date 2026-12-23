import { describe, expect, test } from "bun:test";
import { referenceFrequency } from "./reference-tone";

describe("referenceFrequency", () => {
  test("A2 (midi 45) is 110 Hz within 0.01", () => {
    expect(Math.abs(referenceFrequency(45) - 110)).toBeLessThanOrEqual(0.01);
  });

  test("E2 (midi 40) is 82.41 Hz within 0.01", () => {
    expect(Math.abs(referenceFrequency(40) - 82.41)).toBeLessThanOrEqual(0.01);
  });
});
