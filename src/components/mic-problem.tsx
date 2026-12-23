import { StatusLine } from "./status-line";

export type MicErrorKind = "blocked" | "missing" | "insecure" | "other";

export type MicError = { kind: MicErrorKind; message: string };

/**
 * Maps a failed mic open to one of the four kinds. The raw message stays in
 * `message` so "other" can be logged, never shown on screen.
 */
// eslint-disable-next-line react-refresh/only-export-components -- imported by the listener hook; the task allows no extra file
export function classifyMicError(e: unknown): MicError {
  const message = e instanceof Error ? e.message : String(e);
  // Plain http has no mediaDevices at all; engine.start() then throws a
  // TypeError, which lands here.
  if (!navigator.mediaDevices?.getUserMedia) return { kind: "insecure", message };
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

const COPY: Record<MicErrorKind, { say: string; sub: string }> = {
  blocked: { say: "Microphone is blocked", sub: "Allow it in the browser settings, then reload" },
  missing: { say: "No microphone found", sub: "Plug one in, then try again" },
  insecure: { say: "Needs a secure address", sub: "Open the https address of this page" },
  other: { say: "Couldn't open the microphone", sub: "Reload the page and try again" },
};

/**
 * The say slot when the mic could not open: the same two-line status as
 * StatusLine, announced once through role="alert". No red, no boxes.
 */
export function MicProblem({ error }: { error: MicError }) {
  const words = COPY[error.kind];
  return (
    <div role="alert">
      <StatusLine say={words.say} sub={words.sub} />
    </div>
  );
}
