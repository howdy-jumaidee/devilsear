// Concert pitch: the frequency the app calls A4. The audio engine counts in
// A440 (its note maths hard codes 440), so every reading is scaled to A440
// on the way in and the engine itself stays untouched. Default is 440, and
// at 440 nothing changes at all.

export const A4_DEFAULT = 440;
export const A4_MIN = 430;
export const A4_MAX = 450;

const A4_STORAGE_KEY = "devilsear.a4";

/**
 * Whole numbers only, kept inside 430 to 450. Anything that is not a finite
 * number (NaN, Infinity, a broken stored value) falls back to 440.
 */
export function clampA4(n: number): number {
  if (!Number.isFinite(n)) return A4_DEFAULT;
  return Math.min(A4_MAX, Math.max(A4_MIN, Math.round(n)));
}

/** The stored concert pitch, or 440 when there is none or storage fails. */
export function loadA4(): number {
  if (typeof window === "undefined") return A4_DEFAULT;
  try {
    const raw = window.localStorage.getItem(A4_STORAGE_KEY);
    if (raw == null || raw.trim() === "") return A4_DEFAULT;
    return clampA4(Number(raw));
  } catch {
    // Ignore storage errors (e.g. private browsing or restricted storage).
    return A4_DEFAULT;
  }
}

/** Store the concert pitch. Storage errors are ignored, like the strobe setting. */
export function saveA4(n: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(A4_STORAGE_KEY, String(clampA4(n)));
  } catch {
    // Ignore storage errors.
  }
}

/**
 * Scale a real frequency to the A440 the engine counts in. A real 442 Hz at
 * concert pitch 442 becomes 440 here, so the engine reads it as A4 in tune.
 */
export function toA440(freq: number, a4: number): number {
  return (freq * A4_DEFAULT) / a4;
}
