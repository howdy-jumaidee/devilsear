import { hear, type Heard, type HearJob } from "./hear";

type WorkerLike = Pick<Worker, "postMessage" | "terminate"> & {
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
};

export type Hearing = {
  /** True while a job is out. The caller skips a frame instead of queueing. */
  busy: () => boolean;
  /** Answers through done, at once or a little later. */
  ask: (job: HearJob, done: (heard: Heard) => void) => void;
  close: () => void;
};

function openWorker(): WorkerLike | null {
  if (typeof Worker === "undefined") return null;
  try {
    return new Worker(new URL("./hear-worker.ts", import.meta.url), { type: "module" });
  } catch {
    return null;
  }
}

/**
 * Sends the heavy work to a worker. Where there is none, or it fails, the same
 * code runs here instead, so the app always listens.
 */
export function createHearing(open: () => WorkerLike | null = openWorker): Hearing {
  let worker: WorkerLike | null = null;
  let opened = false;
  let waiting: { job: HearJob; done: (heard: Heard) => void } | null = null;

  const answer = (heard: Heard) => {
    const done = waiting?.done;
    waiting = null;
    done?.(heard);
  };

  const connect = () => {
    opened = true;
    worker = open();
    if (!worker) return;
    worker.onmessage = (event) => answer(event.data as Heard);
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      if (waiting) answer(hear(waiting.job));
    };
  };

  return {
    busy: () => waiting !== null,
    ask: (job, done) => {
      if (!opened) connect();
      if (!worker) return done(hear(job));
      waiting = { job, done };
      worker.postMessage(job);
    },
    close: () => {
      worker?.terminate();
      worker = null;
      opened = false;
      waiting = null;
    },
  };
}
