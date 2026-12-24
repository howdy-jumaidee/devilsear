import { afterEach, describe, expect, test } from "bun:test";
import type { MicError } from "./mic-errors";
import { createMicKeeper, type MicEngine } from "./mic-keeper";

// Bun has no document or window and only a bare navigator, so each test
// installs small fakes for them and for timers. Real globals return after
// every test.
const realNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const realDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
const realWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;

afterEach(() => {
  if (realNavigator) Object.defineProperty(globalThis, "navigator", realNavigator);
  if (realDocument) Object.defineProperty(globalThis, "document", realDocument);
  else delete (globalThis as { document?: unknown }).document;
  if (realWindow) Object.defineProperty(globalThis, "window", realWindow);
  else delete (globalThis as { window?: unknown }).window;
  globalThis.setTimeout = realSetTimeout;
  globalThis.clearTimeout = realClearTimeout;
});

// Lets pending promises and their callbacks settle using the real event loop.
const tick = () => new Promise<void>((resolve) => realSetTimeout(resolve, 0));

type Listener = (event?: unknown) => void;

type FakeTrack = {
  readyState: "live" | "ended";
  muted: boolean;
  stopCalls: number;
  addEventListener: (type: string, fn: Listener) => void;
  removeEventListener: (type: string, fn: Listener) => void;
  stop: () => void;
  end: () => void;
  listenerCount: () => number;
};

function makeTrack(opts: { muted?: boolean } = {}): FakeTrack {
  const listeners = new Map<string, Set<Listener>>();
  const track: FakeTrack = {
    readyState: "live",
    muted: opts.muted ?? false,
    stopCalls: 0,
    addEventListener(type, fn) {
      const set = listeners.get(type) ?? new Set<Listener>();
      set.add(fn);
      listeners.set(type, set);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    stop() {
      track.stopCalls += 1;
      track.readyState = "ended";
    },
    end() {
      track.readyState = "ended";
      for (const fn of [...(listeners.get("ended") ?? [])]) fn();
    },
    listenerCount() {
      let n = 0;
      for (const set of listeners.values()) n += set.size;
      return n;
    },
  };
  return track;
}

type FakeContext = {
  state: "running" | "suspended" | "interrupted" | "closed";
  sampleRate: number;
  resumeCalls: number;
  closeCalls: number;
  wontResume: boolean;
  rejectResume: boolean;
  addEventListener: (type: string, fn: Listener) => void;
  removeEventListener: (type: string, fn: Listener) => void;
  resume: () => Promise<void>;
  close: () => Promise<void>;
  setState: (next: "running" | "suspended" | "interrupted" | "closed") => void;
  listenerCount: () => number;
};

function makeContext(
  opts: {
    initialState?: "running" | "suspended" | "interrupted";
    hangFirstResume?: boolean;
    wontResume?: boolean;
    rejectResume?: boolean;
  } = {},
): FakeContext {
  const listeners = new Map<string, Set<Listener>>();
  let pendingResolves: Array<() => void> = [];
  let hungOnce = false;

  const fireStateChange = () => {
    for (const fn of [...(listeners.get("statechange") ?? [])]) fn();
  };

  const ctx: FakeContext = {
    state: opts.initialState ?? "running",
    sampleRate: 44100,
    resumeCalls: 0,
    closeCalls: 0,
    wontResume: opts.wontResume ?? false,
    rejectResume: opts.rejectResume ?? false,
    addEventListener(type, fn) {
      const set = listeners.get(type) ?? new Set<Listener>();
      set.add(fn);
      listeners.set(type, set);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    resume() {
      ctx.resumeCalls += 1;
      if (ctx.rejectResume) return Promise.reject(new Error("resume rejected"));
      if (opts.hangFirstResume && !hungOnce) {
        hungOnce = true;
        return new Promise<void>((resolve) => {
          pendingResolves.push(resolve);
        });
      }
      if (ctx.wontResume) return Promise.resolve();
      const changed = ctx.state !== "running";
      ctx.state = "running";
      if (changed) fireStateChange();
      const toResolve = pendingResolves;
      pendingResolves = [];
      for (const r of toResolve) r();
      return Promise.resolve();
    },
    close() {
      ctx.closeCalls += 1;
      ctx.state = "closed";
      return Promise.resolve();
    },
    setState(next) {
      ctx.state = next;
      fireStateChange();
    },
    listenerCount() {
      let n = 0;
      for (const set of listeners.values()) n += set.size;
      return n;
    },
  };
  return ctx;
}

type FakeEngineOpts = {
  hangOnResume?: boolean;
  wontResume?: boolean;
  rejectResume?: boolean;
  manualStart?: boolean;
  failWith?: unknown;
  muted?: boolean;
};

type FakeEngine = MicEngine & {
  fakeCtx: FakeContext | null;
  fakeTrack: FakeTrack | null;
  startCalls: number;
  stopCalls: number;
  finishStart: () => void;
  failStart: (err: unknown) => void;
};

function makeEngine(opts: FakeEngineOpts = {}): FakeEngine {
  let resolveManual: (() => void) | null = null;
  let rejectManual: ((err: unknown) => void) | null = null;

  const setupHandles = () => {
    const track = makeTrack({ muted: opts.muted });
    const ctx = makeContext({
      initialState: opts.hangOnResume || opts.wontResume ? "suspended" : "running",
      hangFirstResume: opts.hangOnResume,
      wontResume: opts.wontResume,
      rejectResume: opts.rejectResume,
    });
    engine.fakeTrack = track;
    engine.fakeCtx = ctx;
    engine.stream = {
      getAudioTracks: () => [track],
      getTracks: () => [track],
    } as unknown as MediaStream;
    engine.ctx = ctx as unknown as AudioContext;
    return ctx;
  };

  const engine: FakeEngine = {
    ctx: null,
    stream: null,
    fakeCtx: null,
    fakeTrack: null,
    fftSize: 8192,
    startCalls: 0,
    stopCalls: 0,
    get sampleRate() {
      return engine.fakeCtx?.sampleRate ?? 44100;
    },
    getTimeDomain: () => null,
    getFrequencyData: () => null,
    async start() {
      engine.startCalls += 1;
      if (opts.failWith !== undefined) {
        throw opts.failWith;
      }
      if (opts.manualStart) {
        await new Promise<void>((resolve, reject) => {
          resolveManual = () => {
            setupHandles();
            resolve();
          };
          rejectManual = reject;
        });
        return;
      }
      const ctx = setupHandles();
      if (opts.hangOnResume || opts.wontResume) {
        try {
          await ctx.resume();
        } catch {
          // Matches AudioEngine.start: resume rejection is swallowed.
        }
      }
    },
    stop() {
      engine.stopCalls += 1;
      engine.fakeTrack?.stop();
      engine.fakeCtx?.close();
      engine.ctx = null;
      engine.stream = null;
    },
    finishStart() {
      resolveManual?.();
    },
    failStart(err) {
      rejectManual?.(err);
    },
  };
  return engine;
}

type PermissionStateOpt = "granted" | "prompt" | "denied" | "missing" | "reject";

function installEnv(
  opts: {
    permission?: PermissionStateOpt;
    visibility?: "visible" | "hidden";
    manualPermission?: boolean;
  } = {},
) {
  const docListeners = new Map<string, Set<{ fn: Listener; capture: boolean }>>();
  const winListeners = new Map<string, Set<Listener>>();
  const pendingQueries: Array<(state: "granted" | "prompt" | "denied") => void> = [];

  let now = 0;
  let nextTimerId = 1;
  const timers = new Map<number, { due: number; fn: () => void }>();

  globalThis.setTimeout = ((fn: () => void, ms = 0) => {
    const id = nextTimerId++;
    timers.set(id, { due: now + ms, fn });
    return id as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout;

  globalThis.clearTimeout = ((id: ReturnType<typeof setTimeout>) => {
    timers.delete(id as unknown as number);
  }) as typeof clearTimeout;

  const permission = opts.permission ?? "prompt";

  const env = {
    permissionState: permission,
    queryCalls: 0,
    document: {
      visibilityState: opts.visibility ?? "visible",
      addEventListener(type: string, fn: Listener, capture = false) {
        const set = docListeners.get(type) ?? new Set();
        set.add({ fn, capture: Boolean(capture) });
        docListeners.set(type, set);
      },
      removeEventListener(type: string, fn: Listener, capture = false) {
        const set = docListeners.get(type);
        if (!set) return;
        for (const entry of set) {
          if (entry.fn === fn && entry.capture === Boolean(capture)) {
            set.delete(entry);
          }
        }
      },
    },
    window: {
      addEventListener(type: string, fn: Listener) {
        const set = winListeners.get(type) ?? new Set();
        set.add(fn);
        winListeners.set(type, set);
      },
      removeEventListener(type: string, fn: Listener) {
        winListeners.get(type)?.delete(fn);
      },
    },
    setVisibility(state: "visible" | "hidden") {
      env.document.visibilityState = state;
    },
    fireDocument(type: string, event: unknown = {}) {
      for (const entry of [...(docListeners.get(type) ?? [])]) {
        entry.fn(event);
      }
    },
    fireWindow(type: string, event: unknown = {}) {
      for (const fn of [...(winListeners.get(type) ?? [])]) {
        fn(event);
      }
    },
    tap(target: unknown = null) {
      env.fireDocument("pointerup", { target });
      env.fireDocument("touchend", { target });
      env.fireDocument("click", { target });
    },
    resolvePermission(state: "granted" | "prompt" | "denied") {
      const fn = pendingQueries.shift();
      fn?.(state);
    },
    advance(ms: number) {
      now += ms;
      for (const [id, timer] of [...timers.entries()]) {
        if (timer.due <= now) {
          timers.delete(id);
          timer.fn();
        }
      }
    },
    pendingTimerCount() {
      return timers.size;
    },
    globalListenerCount() {
      let n = 0;
      for (const set of docListeners.values()) n += set.size;
      for (const set of winListeners.values()) n += set.size;
      return n;
    },
  };

  const permissions =
    permission === "missing"
      ? undefined
      : {
          query: () => {
            env.queryCalls += 1;
            if (env.permissionState === "reject") {
              return Promise.reject(new TypeError("unsupported"));
            }
            if (opts.manualPermission) {
              return new Promise<{ state: string }>((resolve) => {
                pendingQueries.push((state) => resolve({ state }));
              });
            }
            return Promise.resolve({ state: env.permissionState });
          },
        };

  Object.defineProperty(globalThis, "navigator", {
    value: {
      mediaDevices: { getUserMedia: () => Promise.resolve() },
      ...(permissions ? { permissions } : {}),
    },
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "document", {
    value: env.document,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "window", {
    value: env.window,
    configurable: true,
    writable: true,
  });

  return env;
}

function makeHarness(factory?: (index: number) => FakeEngine) {
  const engines: FakeEngine[] = [];
  const liveEvents: boolean[] = [];
  const wantedEvents: boolean[] = [];
  const errorEvents: (MicError | null)[] = [];

  const keeper = createMicKeeper({
    createEngine: () => {
      const eng = factory ? factory(engines.length) : makeEngine();
      engines.push(eng);
      return eng;
    },
    onLive: (live) => liveEvents.push(live),
    onWanted: (wanted) => wantedEvents.push(wanted),
    onError: (err) => errorEvents.push(err),
  });

  return { keeper, engines, liveEvents, wantedEvents, errorEvents };
}

function notAllowedError() {
  const err = new Error("Permission denied");
  err.name = "NotAllowedError";
  return err;
}

describe("createMicKeeper", () => {
  test("1. opens on attach when granted, stays quiet on prompt, missing API, or hidden page", async () => {
    // Granted and visible: opens automatically.
    installEnv({ permission: "granted", visibility: "visible" });
    const granted = makeHarness();
    const detach1 = granted.keeper.attach();
    await tick();
    expect(granted.engines).toHaveLength(1);
    expect(granted.liveEvents).toEqual([true]);
    detach1();

    // Prompt: waits for a gesture.
    installEnv({ permission: "prompt", visibility: "visible" });
    const prompt = makeHarness();
    const detach2 = prompt.keeper.attach();
    await tick();
    expect(prompt.engines).toHaveLength(0);
    expect(prompt.liveEvents).toEqual([]);
    detach2();

    // Missing permissions API: waits for a gesture.
    installEnv({ permission: "missing", visibility: "visible" });
    const missing = makeHarness();
    const detach3 = missing.keeper.attach();
    await tick();
    expect(missing.engines).toHaveLength(0);
    detach3();

    // Rejected permissions query: waits for a gesture.
    installEnv({ permission: "reject", visibility: "visible" });
    const rejected = makeHarness();
    const detach4 = rejected.keeper.attach();
    await tick();
    expect(rejected.engines).toHaveLength(0);
    detach4();

    // Granted but page hidden: waits until visible.
    installEnv({ permission: "granted", visibility: "hidden" });
    const hidden = makeHarness();
    const detach5 = hidden.keeper.attach();
    await tick();
    expect(hidden.engines).toHaveLength(0);
    detach5();
  });

  test("2. first tap opens, and several events from one tap open one mic", async () => {
    const env = installEnv({ permission: "prompt" });
    const h = makeHarness((i) => makeEngine({ manualStart: i === 0 }));
    const detach = h.keeper.attach();
    await tick();
    expect(h.engines).toHaveLength(0);

    // A single touch tap fires pointerup, touchend and click together.
    env.tap();
    expect(h.engines).toHaveLength(1);
    expect(h.engines[0].startCalls).toBe(1);

    h.engines[0].finishStart();
    await tick();
    expect(h.liveEvents).toEqual([true]);
    expect(h.engines).toHaveLength(1);
    detach();
  });

  test("3. a tap on the mic button is ignored by the document listener", async () => {
    const env = installEnv({ permission: "prompt" });
    const h = makeHarness();
    const detach = h.keeper.attach();
    await tick();

    const insideButton = {
      closest: (selector: string) => (selector === "[data-mic-button]" ? {} : null),
    };
    env.tap(insideButton);
    await tick();
    expect(h.engines).toHaveLength(0);
    expect(h.liveEvents).toEqual([]);

    const outsideButton = { closest: () => null };
    env.tap(outsideButton);
    await tick();
    expect(h.engines).toHaveLength(1);
    expect(h.liveEvents).toEqual([true]);
    detach();
  });

  test("4. a start that hangs on a suspended context finishes on the next tap with the same engine", async () => {
    const env = installEnv({ permission: "granted" });
    const h = makeHarness(() => makeEngine({ hangOnResume: true }));
    const detach = h.keeper.attach();
    await tick();

    // Auto open created the engine, but ctx.resume() is still hanging.
    expect(h.engines).toHaveLength(1);
    expect(h.engines[0].ctx).not.toBeNull();
    expect(h.engines[0].fakeCtx?.state).toBe("suspended");
    expect(h.liveEvents).toEqual([]);

    // Next user gesture resumes the same context and lets start() settle.
    env.tap();
    await tick();
    expect(h.engines).toHaveLength(1);
    expect(h.keeper.engine()).toBe(h.engines[0]);
    expect(h.engines[0].fakeCtx?.state).toBe("running");
    expect(h.liveEvents).toEqual([true]);

    // Timer firing later leaves the live engine alone.
    env.advance(1000);
    await tick();
    expect(h.engines).toHaveLength(1);
    detach();
  });

  test("5. coming back leaves healthy mic alone, resumes suspended, reopens stuck once, reopens ended", async () => {
    // 5a: Healthy mic is left alone.
    const env1 = installEnv({ permission: "granted" });
    const healthy = makeHarness();
    const detach1 = healthy.keeper.attach();
    await tick();
    expect(healthy.engines).toHaveLength(1);
    const resumesBefore = healthy.engines[0].fakeCtx!.resumeCalls;

    env1.setVisibility("hidden");
    env1.fireDocument("visibilitychange");
    env1.setVisibility("visible");
    env1.fireDocument("visibilitychange");
    await tick();
    expect(healthy.engines).toHaveLength(1);
    expect(healthy.engines[0].fakeCtx!.resumeCalls).toBe(resumesBefore);
    detach1();

    // 5b: Suspended mic resumes cleanly without reopening.
    const env2 = installEnv({ permission: "granted" });
    const suspended = makeHarness();
    const detach2 = suspended.keeper.attach();
    await tick();
    env2.setVisibility("hidden");
    suspended.engines[0].fakeCtx!.setState("suspended");
    expect(suspended.liveEvents).toEqual([true, false]);

    env2.setVisibility("visible");
    env2.fireDocument("visibilitychange");
    await tick();
    expect(suspended.engines).toHaveLength(1);
    expect(suspended.liveEvents).toEqual([true, false, true]);
    env2.advance(1000);
    await tick();
    expect(suspended.engines).toHaveLength(1);
    detach2();

    // 5c: A mic that will not resume is reopened once after 1000 ms, with no loop.
    const env3 = installEnv({ permission: "granted" });
    const stuck = makeHarness(() => makeEngine({ wontResume: true }));
    const detach3 = stuck.keeper.attach();
    await tick();
    expect(stuck.engines).toHaveLength(1);

    env3.setVisibility("visible");
    env3.fireDocument("visibilitychange");
    // A second return before 1000 ms must not reset the timer.
    env3.advance(500);
    env3.fireWindow("pageshow");
    env3.advance(500);
    await tick();
    expect(stuck.engines).toHaveLength(2);
    expect(stuck.engines[0].stopCalls).toBe(1);

    // No further reopens even after more time passes.
    env3.advance(5000);
    await tick();
    expect(stuck.engines).toHaveLength(2);
    detach3();

    // 5d: An ended track while hidden opens a new engine on return.
    const env4 = installEnv({ permission: "granted" });
    const ended = makeHarness();
    const detach4 = ended.keeper.attach();
    await tick();
    expect(ended.engines).toHaveLength(1);

    env4.setVisibility("hidden");
    ended.engines[0].fakeTrack!.end();
    await tick();
    expect(ended.liveEvents).toEqual([true, false]);
    expect(ended.engines).toHaveLength(1);

    env4.setVisibility("visible");
    env4.fireDocument("visibilitychange");
    await tick();
    expect(ended.engines).toHaveLength(2);
    expect(ended.engines[0].stopCalls).toBe(1);
    expect(ended.liveEvents).toEqual([true, false, true]);
    detach4();
  });

  test("6. visibilitychange and pageshow together open one mic", async () => {
    const env = installEnv({
      permission: "granted",
      visibility: "hidden",
      manualPermission: true,
    });
    const h = makeHarness();
    const detach = h.keeper.attach();
    await tick();
    expect(h.engines).toHaveLength(0);

    env.setVisibility("visible");
    env.fireDocument("visibilitychange");
    env.fireWindow("pageshow");
    expect(env.queryCalls).toBe(2);

    env.resolvePermission("granted");
    env.resolvePermission("granted");
    await tick();
    expect(h.engines).toHaveLength(1);
    expect(h.liveEvents).toEqual([true]);
    detach();
  });

  test("7. after stop, neither a tap nor coming back opens the mic, while start() does", async () => {
    const env = installEnv({ permission: "granted" });
    const h = makeHarness();
    const detach = h.keeper.attach();
    await tick();
    expect(h.engines).toHaveLength(1);
    expect(h.liveEvents).toEqual([true]);

    h.keeper.stop();
    expect(h.wantedEvents).toEqual([false]);
    expect(h.liveEvents).toEqual([true, false]);
    expect(h.keeper.engine()).toBeNull();

    // Taps and page returns stay silent while not wanted.
    env.tap();
    env.setVisibility("hidden");
    env.fireDocument("visibilitychange");
    env.setVisibility("visible");
    env.fireDocument("visibilitychange");
    env.fireWindow("pageshow");
    await tick();
    expect(h.engines).toHaveLength(1);

    // Explicit start() wants the mic again and opens it.
    h.keeper.start();
    await tick();
    expect(h.wantedEvents).toEqual([false, true]);
    expect(h.engines).toHaveLength(2);
    expect(h.liveEvents).toEqual([true, false, true]);
    detach();
  });

  test("8. failed auto open is silent and next tap retries; failed tap reports error and later taps stay quiet until start()", async () => {
    const env = installEnv({ permission: "granted" });
    let shouldFail = true;
    const h = makeHarness(() =>
      shouldFail ? makeEngine({ failWith: notAllowedError() }) : makeEngine(),
    );
    const detach = h.keeper.attach();
    await tick();

    // Automatic open failed silently: no error reported, next tap tries again.
    expect(h.engines).toHaveLength(1);
    expect(h.engines[0].stopCalls).toBe(1);
    expect(h.errorEvents).toEqual([]);
    expect(h.keeper.engine()).toBeNull();

    // First tap fails: reports classified error and gives up on later taps.
    env.tap();
    await tick();
    expect(h.engines).toHaveLength(2);
    expect(h.errorEvents).toHaveLength(1);
    expect(h.errorEvents[0]?.kind).toBe("blocked");

    // Later taps do not ask again.
    env.tap();
    await tick();
    expect(h.engines).toHaveLength(2);

    // Explicit start() clears gaveUp and error and tries again.
    shouldFail = false;
    h.keeper.start();
    await tick();
    expect(h.engines).toHaveLength(3);
    expect(h.errorEvents.at(-1)).toBeNull();
    expect(h.liveEvents).toEqual([true]);
    detach();
  });

  test("9. taps with a live mic, muted track included, change nothing", async () => {
    const env = installEnv({ permission: "granted" });
    const h = makeHarness(() => makeEngine({ muted: true }));
    const detach = h.keeper.attach();
    await tick();

    expect(h.engines).toHaveLength(1);
    expect(h.liveEvents).toEqual([true]);
    const resumesBefore = h.engines[0].fakeCtx!.resumeCalls;

    env.tap();
    env.advance(2000);
    await tick();
    expect(h.engines).toHaveLength(1);
    expect(h.engines[0].stopCalls).toBe(0);
    expect(h.engines[0].fakeCtx!.resumeCalls).toBe(resumesBefore);

    // Coming back from hidden with a muted track DOES revive and reopen once.
    env.setVisibility("visible");
    env.fireDocument("visibilitychange");
    env.advance(1000);
    await tick();
    expect(h.engines).toHaveLength(2);
    expect(h.engines[0].stopCalls).toBe(1);
    detach();
  });

  test("10. detach removes every listener and stops the mic, also one that is still opening", async () => {
    // 10a: Live mic is stopped and all listeners (document, window, ctx, track) removed.
    const env1 = installEnv({ permission: "granted" });
    const live = makeHarness();
    const detach1 = live.keeper.attach();
    await tick();
    const eng = live.engines[0];
    expect(env1.globalListenerCount()).toBeGreaterThan(0);
    expect(eng.fakeCtx!.listenerCount()).toBe(1);
    expect(eng.fakeTrack!.listenerCount()).toBe(1);

    detach1();
    expect(env1.globalListenerCount()).toBe(0);
    expect(eng.fakeCtx!.listenerCount()).toBe(0);
    expect(eng.fakeTrack!.listenerCount()).toBe(0);
    expect(eng.stopCalls).toBe(1);
    expect(live.keeper.engine()).toBeNull();

    // 10b: Engine still opening is stopped once start() resolves.
    const env2 = installEnv({ permission: "prompt" });
    const opening = makeHarness(() => makeEngine({ manualStart: true }));
    const detach2 = opening.keeper.attach();
    await tick();

    env2.tap();
    expect(opening.engines).toHaveLength(1);
    detach2();
    expect(env2.globalListenerCount()).toBe(0);
    expect(opening.keeper.engine()).toBeNull();

    opening.engines[0].finishStart();
    await tick();
    expect(opening.engines[0].stopCalls).toBeGreaterThanOrEqual(2);
    expect(opening.engines[0].fakeCtx!.listenerCount()).toBe(0);
    expect(opening.engines[0].fakeTrack!.listenerCount()).toBe(0);
    expect(opening.liveEvents).toEqual([]);
  });

  test("context statechange tries resume once while visible without reopening, and ended track while visible reopens", async () => {
    const env = installEnv({ permission: "granted" });
    const h = makeHarness();
    const detach = h.keeper.attach();
    await tick();
    expect(h.engines).toHaveLength(1);

    // State drops to interrupted while visible (e.g. phone call): calls resume once, no reopen.
    h.engines[0].fakeCtx!.wontResume = true;
    const resumesBefore = h.engines[0].fakeCtx!.resumeCalls;
    h.engines[0].fakeCtx!.setState("interrupted");
    await tick();
    expect(h.liveEvents).toEqual([true, false]);
    expect(h.engines[0].fakeCtx!.resumeCalls).toBe(resumesBefore + 1);
    env.advance(5000);
    await tick();
    expect(h.engines).toHaveLength(1);

    // Track ends while visible: closes and opens a new engine automatically.
    h.engines[0].fakeTrack!.end();
    await tick();
    expect(h.engines).toHaveLength(2);
    expect(h.engines[0].stopCalls).toBe(1);
    expect(h.liveEvents).toEqual([true, false, true]);
    detach();
  });
});
