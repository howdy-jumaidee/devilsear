import { hear, type HearJob } from "./hear";

// Runs the heavy part of listening off the main thread, so drawing never waits
// for it (DE-29). One job in, one answer out, in order.
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<HearJob>) => void) | null;
  postMessage: (answer: unknown) => void;
};

scope.onmessage = (event) => scope.postMessage(hear(event.data));
