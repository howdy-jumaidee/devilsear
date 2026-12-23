import { afterEach, describe, expect, test } from "bun:test";
import { keepScreenAwake } from "./screen-awake";

// Bun has no document and only a bare navigator, so each test installs small
// fakes for them. The real globals are put back after every test.
const realNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const realDocument = Object.getOwnPropertyDescriptor(globalThis, "document");

afterEach(() => {
  if (realNavigator) Object.defineProperty(globalThis, "navigator", realNavigator);
  if (realDocument) Object.defineProperty(globalThis, "document", realDocument);
  else delete (globalThis as { document?: unknown }).document;
});

// Lets pending promises and their .then callbacks run.
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

type FakeSentinel = {
  released: boolean;
  releaseCalls: number;
  release: () => Promise<void>;
};

function fakeSentinel(): FakeSentinel {
  const sentinel: FakeSentinel = {
    released: false,
    releaseCalls: 0,
    release: () => {
      sentinel.releaseCalls += 1;
      sentinel.released = true;
      return Promise.resolve();
    },
  };
  return sentinel;
}

function installEnv(
  opts: {
    supported?: boolean;
    visibility?: "visible" | "hidden";
    refuse?: boolean;
    manual?: boolean;
  } = {},
) {
  const listeners = new Set<() => void>();
  const env = {
    requests: 0,
    sentinels: [] as FakeSentinel[],
    pending: [] as Array<() => void>,
    document: {
      visibilityState: opts.visibility ?? "visible",
      addEventListener: (type: string, fn: () => void) => {
        if (type === "visibilitychange") listeners.add(fn);
      },
      removeEventListener: (type: string, fn: () => void) => {
        listeners.delete(fn);
      },
    },
    setVisibility(state: "visible" | "hidden") {
      env.document.visibilityState = state;
    },
    fireVisibility() {
      for (const fn of listeners) fn();
    },
    listenerCount() {
      return listeners.size;
    },
    // Resolve the oldest pending request, as if the browser granted it.
    grantNext() {
      const resolve = env.pending.shift();
      if (resolve) resolve();
    },
  };

  const wakeLock = {
    request: (): Promise<FakeSentinel> => {
      env.requests += 1;
      // A refusal: low battery, a policy, a hidden page.
      if (opts.refuse) return Promise.reject(new Error("denied"));
      const sentinel = fakeSentinel();
      env.sentinels.push(sentinel);
      // manual: the test decides when the lock arrives.
      if (opts.manual) return new Promise((resolve) => env.pending.push(() => resolve(sentinel)));
      return Promise.resolve(sentinel);
    },
  };

  Object.defineProperty(globalThis, "navigator", {
    value: opts.supported === false ? {} : { wakeLock },
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "document", {
    value: env.document,
    configurable: true,
    writable: true,
  });

  return env;
}

describe("keepScreenAwake", () => {
  test("asks once and releases on stop", async () => {
    const env = installEnv();
    const stop = keepScreenAwake();
    await tick();
    expect(env.requests).toBe(1);
    expect(env.sentinels[0].released).toBe(false);

    stop();
    await tick();
    expect(env.sentinels[0].released).toBe(true);
    expect(env.sentinels[0].releaseCalls).toBe(1);
    expect(env.listenerCount()).toBe(0);

    // Calling stop twice is safe.
    stop();
    await tick();
    expect(env.sentinels[0].releaseCalls).toBe(1);
  });

  test("does nothing when the browser has no wake lock", () => {
    const env = installEnv({ supported: false });
    const stop = keepScreenAwake();
    expect(env.requests).toBe(0);
    expect(env.listenerCount()).toBe(0);
    stop();
  });

  test("swallows a refused request", async () => {
    const env = installEnv({ refuse: true });
    const stop = keepScreenAwake();
    await tick();
    expect(env.requests).toBe(1);
    expect(env.sentinels.length).toBe(0);

    // A refusal must not block the next attempt.
    env.fireVisibility();
    await tick();
    expect(env.requests).toBe(2);
    stop();
  });

  test("asks again when the page is visible after the lock was dropped", async () => {
    const env = installEnv();
    const stop = keepScreenAwake();
    await tick();
    expect(env.requests).toBe(1);

    // The browser drops the lock by itself when the page is hidden.
    env.setVisibility("hidden");
    env.sentinels[0].released = true;
    env.fireVisibility();
    await tick();
    expect(env.requests).toBe(1);

    env.setVisibility("visible");
    env.fireVisibility();
    await tick();
    expect(env.requests).toBe(2);
    expect(env.sentinels[1].released).toBe(false);
    stop();
  });

  test("does not ask when hidden or when a live lock is held", async () => {
    const env = installEnv({ visibility: "hidden" });
    const stop = keepScreenAwake();
    await tick();
    expect(env.requests).toBe(0);

    env.setVisibility("visible");
    env.fireVisibility();
    await tick();
    expect(env.requests).toBe(1);

    // A live lock is held, so another visibility change asks for nothing.
    env.fireVisibility();
    await tick();
    expect(env.requests).toBe(1);
    stop();
  });

  test("stop while the request is pending releases the lock when it arrives", async () => {
    const env = installEnv({ manual: true });
    const stop = keepScreenAwake();
    expect(env.requests).toBe(1);

    stop();
    await tick();
    expect(env.sentinels[0].releaseCalls).toBe(0);
    expect(env.listenerCount()).toBe(0);

    // The lock arrives after the caller let go, so it is dropped at once.
    env.grantNext();
    await tick();
    expect(env.sentinels[0].released).toBe(true);
    expect(env.sentinels[0].releaseCalls).toBe(1);
  });

  test("two requests in flight leave exactly one live lock", async () => {
    const env = installEnv({ manual: true });
    const stop = keepScreenAwake();
    expect(env.requests).toBe(1);

    // The page comes back while the first request is still pending, so a
    // second request goes out.
    env.setVisibility("hidden");
    env.fireVisibility();
    env.setVisibility("visible");
    env.fireVisibility();
    expect(env.requests).toBe(2);

    env.grantNext();
    await tick();
    env.grantNext();
    await tick();

    // The first lock is kept, the second is dropped at once.
    expect(env.sentinels[0].released).toBe(false);
    expect(env.sentinels[1].released).toBe(true);
    expect(env.sentinels[1].releaseCalls).toBe(1);

    stop();
    await tick();
    expect(env.sentinels[0].released).toBe(true);
  });

  test("nothing is asked for after stop", async () => {
    const env = installEnv();
    const stop = keepScreenAwake();
    await tick();
    expect(env.requests).toBe(1);
    stop();
    await tick();

    env.setVisibility("hidden");
    env.fireVisibility();
    env.setVisibility("visible");
    env.fireVisibility();
    await tick();
    expect(env.requests).toBe(1);
    expect(env.listenerCount()).toBe(0);
  });
});
