import { type MicError, type MicErrorKind } from "../lib/mic-errors";
import { StatusLine } from "./status-line";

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
      <StatusLine say={words.say} sub={words.sub} live={false} />
    </div>
  );
}
