import { expect, test } from "bun:test";
import { hear, type Heard, type HearJob } from "./hear";
import { createHearing } from "./hearing";

const samples = Float32Array.from(
  { length: 8192 },
  (_, i) => 0.3 * Math.sin((2 * Math.PI * 440 * i) / 48000),
);
const job: HearJob = { want: "pitch", samples, sampleRate: 48000 };

function fakeWorker() {
  return {
    sent: [] as HearJob[],
    closed: false,
    onmessage: null as ((event: MessageEvent) => void) | null,
    onerror: null as ((event: ErrorEvent) => void) | null,
    postMessage(j: HearJob) {
      this.sent.push(j);
    },
    terminate() {
      this.closed = true;
    },
  };
}

test("without a worker the answer comes at once, from the same code", () => {
  const hearing = createHearing(() => null);
  let heard: Heard | null = null;
  hearing.ask(job, (h) => (heard = h));
  expect(heard as Heard | null).toEqual(hear(job));
  expect(hearing.busy()).toBe(false);
});

test("with a worker it is busy until the answer comes", () => {
  const worker = fakeWorker();
  const hearing = createHearing(() => worker);
  const answers: Heard[] = [];
  hearing.ask(job, (h) => answers.push(h));
  expect(hearing.busy()).toBe(true);
  expect(answers).toHaveLength(0);
  worker.onmessage?.({ data: hear(job) } as MessageEvent);
  expect(hearing.busy()).toBe(false);
  expect(answers[0].pitch?.freq).toBeCloseTo(440, 0);
});

test("a worker that breaks does not stop the listening", () => {
  const worker = fakeWorker();
  const hearing = createHearing(() => worker);
  const answers: Heard[] = [];
  hearing.ask(job, (h) => answers.push(h));
  worker.onerror?.({} as ErrorEvent);
  expect(worker.closed).toBe(true);
  hearing.ask(job, (h) => answers.push(h));
  expect(answers).toHaveLength(2);
  expect(worker.sent).toHaveLength(1);
});
