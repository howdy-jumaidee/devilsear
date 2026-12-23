export type MicErrorKind = "blocked" | "missing" | "insecure" | "other";

export type MicError = { kind: MicErrorKind; message: string };

/**
 * Maps a failed mic open to one of four kinds. The raw message stays in
 * `message` so "other" can be logged, never shown on screen.
 */
export function classifyMicError(e: unknown): MicError {
  const message = e instanceof Error ? e.message : String(e);
  // Plain http has no mediaDevices at all; engine.start() then throws a
  // TypeError, which lands here.
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return { kind: "insecure", message };
  }
  const name = e instanceof Error ? e.name : "";
  if (name === "NotAllowedError" || /denied/i.test(message)) {
    return { kind: "blocked", message };
  }
  if (/NotFound|Overconstrained|NotReadable/i.test(name + " " + message)) {
    return { kind: "missing", message };
  }
  console.error("Couldn't open the microphone:", e);
  return { kind: "other", message };
}
