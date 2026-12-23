import { afterEach, describe, expect, test } from "bun:test";
import { A4_DEFAULT, A4_MAX, A4_MIN, clampA4, loadA4, saveA4, toA440 } from "./concert-pitch";

// Bun has no window, so each test installs a small fake for it. The real
// global is put back after every test.
const realWindow = Object.getOwnPropertyDescriptor(globalThis, "window");

afterEach(() => {
  if (realWindow) Object.defineProperty(globalThis, "window", realWindow);
  else delete (globalThis as { window?: unknown }).window;
});

function installStorage(
  initial: Record<string, string> = {},
  opts: { throwOnGet?: boolean; throwOnSet?: boolean } = {},
) {
  const data = new Map<string, string>(Object.entries(initial));
  const localStorage = {
    getItem: (key: string): string | null => {
      if (opts.throwOnGet) throw new Error("storage denied");
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    setItem: (key: string, value: string): void => {
      if (opts.throwOnSet) throw new Error("storage denied");
      data.set(key, value);
    },
  };
  Object.defineProperty(globalThis, "window", {
    value: { localStorage },
    configurable: true,
    writable: true,
  });
  return data;
}

describe("clampA4", () => {
  test("keeps whole numbers inside 430 to 450", () => {
    expect(clampA4(440)).toBe(440);
    expect(clampA4(442)).toBe(442);
    expect(clampA4(A4_MIN)).toBe(430);
    expect(clampA4(A4_MAX)).toBe(450);
    expect(clampA4(429)).toBe(430);
    expect(clampA4(451)).toBe(450);
    expect(clampA4(0)).toBe(430);
  });

  test("rounds to whole numbers", () => {
    expect(clampA4(442.4)).toBe(442);
    expect(clampA4(442.5)).toBe(443);
  });

  test("anything that is not a finite number gives 440", () => {
    expect(clampA4(NaN)).toBe(440);
    expect(clampA4(Infinity)).toBe(440);
    expect(clampA4(-Infinity)).toBe(440);
  });
});

describe("toA440", () => {
  test("scales a real frequency to the A440 the engine counts in", () => {
    expect(toA440(440, 440)).toBe(440);
    expect(toA440(442, 442)).toBe(440);
    expect(toA440(450, 450)).toBe(440);
    expect(Math.abs(toA440(110, 442) - 110 * (440 / 442))).toBeLessThanOrEqual(1e-9);
  });
});

describe("loadA4 and saveA4", () => {
  test("round trips through localStorage under the devilsear.a4 key", () => {
    const data = installStorage();
    expect(loadA4()).toBe(A4_DEFAULT);
    saveA4(442);
    expect(data.get("devilsear.a4")).toBe("442");
    expect(loadA4()).toBe(442);
  });

  test("a stored value outside the range is clamped", () => {
    installStorage({ "devilsear.a4": "500" });
    expect(loadA4()).toBe(450);
    installStorage({ "devilsear.a4": "100" });
    expect(loadA4()).toBe(430);
  });

  test("broken storage gives 440 and never throws", () => {
    installStorage({ "devilsear.a4": "not a number" });
    expect(loadA4()).toBe(440);

    installStorage({}, { throwOnGet: true, throwOnSet: true });
    expect(loadA4()).toBe(440);
    expect(() => saveA4(442)).not.toThrow();
  });

  test("saveA4 stores the clamped whole number", () => {
    const data = installStorage();
    saveA4(451.6);
    expect(data.get("devilsear.a4")).toBe("450");
  });

  test("no window at all gives 440 and never throws", () => {
    Object.defineProperty(globalThis, "window", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    expect(loadA4()).toBe(A4_DEFAULT);
    expect(() => saveA4(442)).not.toThrow();
  });
});
