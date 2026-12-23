// A phone on a music stand goes dark in the middle of tuning. While the mic
// is on, a screen wake lock keeps the screen on. The tuner works fine without
// the lock, so every refusal and rejection here is swallowed on purpose.

export function keepScreenAwake(): () => void {
  // lib.dom types wakeLock as always present, but older browsers and some
  // webviews have none.
  const wakeLock = (navigator as { wakeLock?: WakeLock }).wakeLock;
  if (!wakeLock) return () => {};

  let lock: WakeLockSentinel | null = null;
  let stopped = false;

  const letGo = (sentinel: WakeLockSentinel) => {
    // A rejected release() must not surface as an unhandled rejection.
    sentinel.release().catch(() => {});
  };

  const ask = () => {
    if (stopped) return;
    // The browser refuses the lock while the page is hidden, so do not ask.
    if (document.visibilityState !== "visible") return;
    // A live lock already keeps the screen on.
    if (lock && !lock.released) return;
    wakeLock.request("screen").then(
      (sentinel) => {
        // There is no "request pending" flag on purpose: a refusal that
        // arrives after the page came back would block the next attempt.
        // Check when the lock arrives instead. If the caller already let go,
        // or another lock arrived first, drop this one at once.
        if (stopped || (lock && !lock.released)) {
          letGo(sentinel);
          return;
        }
        lock = sentinel;
      },
      () => {
        // Refused: low battery, a policy, a hidden page. The tuner works
        // without the lock.
      },
    );
  };

  // The browser drops the lock by itself when the page is hidden. Ask again
  // when it comes back.
  document.addEventListener("visibilitychange", ask);
  ask();

  return () => {
    if (stopped) return; // Calling twice is safe.
    stopped = true;
    document.removeEventListener("visibilitychange", ask);
    if (lock) {
      letGo(lock);
      lock = null;
    }
  };
}
