import type { AudioEngine } from "./audio-engine";
import { classifyMicError, type MicError } from "./mic-errors";

export type MicEngine = Pick<
  AudioEngine,
  | "start"
  | "stop"
  | "ctx"
  | "stream"
  | "getTimeDomain"
  | "getFrequencyData"
  | "sampleRate"
  | "fftSize"
>;

export type MicKeeperOptions = {
  createEngine: () => MicEngine;
  onLive: (live: boolean) => void;
  onWanted: (wanted: boolean) => void;
  onError: (error: MicError | null) => void;
};

export type MicKeeper = {
  attach: () => () => void;
  start: () => void;
  stop: () => void;
  engine: () => MicEngine | null;
};

const REVIVE_DELAY_MS = 1000;
const GESTURE_EVENTS = ["pointerup", "touchend", "click"] as const;

function getAudioTrack(eng: MicEngine | null): MediaStreamTrack | null {
  return eng?.stream?.getAudioTracks()[0] ?? null;
}

function isEngineLive(eng: MicEngine | null): boolean {
  const track = getAudioTrack(eng);
  return eng?.ctx?.state === "running" && track?.readyState === "live";
}

function isVisible(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "visible";
}

function isInsideMicButton(target: EventTarget | null): boolean {
  // The target can be the document itself, which has no closest().
  return Boolean((target as Element | null)?.closest?.("[data-mic-button]"));
}

async function isMicPermissionGranted(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) return false;
  try {
    const status = await navigator.permissions.query({
      name: "microphone" as PermissionName,
    });
    return status?.state === "granted";
  } catch {
    return false;
  }
}

export function createMicKeeper({
  createEngine,
  onLive,
  onWanted,
  onError,
}: MicKeeperOptions): MicKeeper {
  let wanted = true;
  let current: MicEngine | null = null;
  let everLive = false;
  let gaveUp = false;
  let live = false;
  let attached = false;
  let attachToken = 0;

  let reviveTimer: ReturnType<typeof setTimeout> | null = null;
  let reviveChecksMuted = false;
  let removeEngineListeners: (() => void) | null = null;

  const setWanted = (next: boolean) => {
    if (wanted === next) return;
    wanted = next;
    onWanted(wanted);
  };

  const syncLive = () => {
    const next = isEngineLive(current);
    if (next) everLive = true;
    if (next !== live) {
      live = next;
      onLive(live);
    }
  };

  const clearReviveTimer = () => {
    if (reviveTimer !== null) {
      clearTimeout(reviveTimer);
      reviveTimer = null;
    }
    reviveChecksMuted = false;
  };

  const detachEngineListeners = () => {
    if (removeEngineListeners) {
      removeEngineListeners();
      removeEngineListeners = null;
    }
  };

  const closeEngine = () => {
    clearReviveTimer();
    // Remove listeners before stop so closing the context or track cannot
    // trigger statechange or ended handlers on an engine being torn down.
    detachEngineListeners();
    const eng = current;
    current = null;
    if (eng) eng.stop();
    syncLive();
  };

  const resumeContext = (eng: MicEngine, ctx: AudioContext) => {
    try {
      Promise.resolve(ctx.resume())
        .then(() => {
          if (current === eng) syncLive();
        })
        .catch(() => {});
    } catch {
      // Swallowed: a closed or interrupted context may reject or throw.
    }
  };

  const attachEngineListeners = (eng: MicEngine) => {
    detachEngineListeners();
    const ctx = eng.ctx;
    const track = getAudioTrack(eng);

    const onStateChange = () => {
      if (current !== eng) return;
      syncLive();
      // Try resuming once while visible, without reopening, since a phone call
      // may still hold the audio route.
      if (ctx && ctx.state !== "running" && wanted && isVisible()) {
        resumeContext(eng, ctx);
      }
    };

    const onTrackEnded = () => {
      if (current !== eng) return;
      syncLive();
      // While hidden, wait for the page to come back before opening a new mic.
      if (attached && wanted && isVisible()) {
        closeEngine();
        open(false);
      }
    };

    ctx?.addEventListener("statechange", onStateChange);
    track?.addEventListener("ended", onTrackEnded);

    removeEngineListeners = () => {
      ctx?.removeEventListener("statechange", onStateChange);
      track?.removeEventListener("ended", onTrackEnded);
    };
  };

  const open = (byUser: boolean) => {
    if (current) return;
    const eng = createEngine();
    // Claim before the await so concurrent triggers never open a second mic.
    current = eng;

    eng.start().then(
      () => {
        if (current !== eng) {
          eng.stop();
          return;
        }
        attachEngineListeners(eng);
        gaveUp = false;
        onError(null);
        syncLive();
      },
      (err: unknown) => {
        eng.stop();
        if (current !== eng) return;
        current = null;
        syncLive();
        if (byUser) {
          // Stop asking on every tap after a user triggered open fails.
          gaveUp = true;
          onError(classifyMicError(err));
        }
      },
    );
  };

  const revive = (byUser: boolean, checkMuted: boolean) => {
    const eng = current;
    if (!eng) return;
    // ctx is still null while getUserMedia waits on the permission prompt.
    if (!eng.ctx) return;

    const track = getAudioTrack(eng);
    if (track?.readyState === "ended") {
      closeEngine();
      open(byUser);
      return;
    }

    resumeContext(eng, eng.ctx);
    reviveChecksMuted = reviveChecksMuted || checkMuted;

    if (reviveTimer === null) {
      const target = eng;
      reviveTimer = setTimeout(() => {
        const shouldCheckMuted = reviveChecksMuted;
        reviveTimer = null;
        reviveChecksMuted = false;
        if (!attached || !wanted || !isVisible()) return;
        if (current !== target) return;
        const stillUnwell =
          !isEngineLive(target) || (shouldCheckMuted && Boolean(getAudioTrack(target)?.muted));
        if (!stillUnwell) return;
        closeEngine();
        open(false);
      }, REVIVE_DELAY_MS);
    }
  };

  const openIfGranted = async (token: number) => {
    if (!attached || !wanted || !isVisible() || current) return;
    const granted = await isMicPermissionGranted();
    if (!granted) return;
    // State may have changed while the permission query was pending.
    if (token !== attachToken || !attached || !wanted || !isVisible() || current) return;
    open(false);
  };

  const handleReturn = (token: number) => {
    if (!attached || !wanted || !isVisible()) return;
    if (current) {
      const track = getAudioTrack(current);
      if (!isEngineLive(current) || Boolean(track?.muted)) {
        revive(false, true);
      }
      return;
    }
    if (everLive) {
      open(false);
    } else {
      void openIfGranted(token);
    }
  };

  const attach = () => {
    if (typeof document === "undefined" || typeof window === "undefined") {
      return () => {};
    }

    attached = true;
    const token = ++attachToken;

    const onGesture = (event: Event) => {
      // The mic button handles its own click. Starting on pointerup would let
      // the following click stop the mic right back.
      if (isInsideMicButton(event.target)) return;
      if (!wanted || gaveUp || isEngineLive(current)) return;
      if (current) {
        revive(true, false);
      } else {
        open(true);
      }
    };

    const onVisibilityChange = () => {
      if (!isVisible()) return;
      handleReturn(token);
    };

    const onPageShow = () => {
      if (!isVisible()) return;
      handleReturn(token);
    };

    for (const type of GESTURE_EVENTS) {
      document.addEventListener(type, onGesture, true);
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", onPageShow);

    void openIfGranted(token);

    let detached = false;
    return () => {
      if (detached) return;
      detached = true;
      for (const type of GESTURE_EVENTS) {
        document.removeEventListener(type, onGesture, true);
      }
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onPageShow);
      if (token !== attachToken) return;
      attached = false;
      attachToken += 1;
      closeEngine();
    };
  };

  const start = () => {
    setWanted(true);
    gaveUp = false;
    onError(null);
    if (!current) {
      open(true);
    } else if (!isEngineLive(current)) {
      revive(true, false);
    }
  };

  const stop = () => {
    setWanted(false);
    closeEngine();
  };

  const engine = () => current;

  return { attach, start, stop, engine };
}
