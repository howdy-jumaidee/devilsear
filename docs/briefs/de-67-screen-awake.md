# DE-67 Keep the screen awake while the mic is on

A phone on a music stand goes dark in the middle of tuning. While the mic is on, the screen stays on.

Work only in `src/lib/screen-awake.ts` (new), `src/lib/screen-awake.test.ts` (new) and `src/hooks/use-listener.ts` (one import, one effect). Add no packages. Never run `bun install`. Do not commit or push. Do not touch `src/lib/audio-engine.ts`. No UI and no copy: nothing on screen changes.

## `src/lib/screen-awake.ts`

`keepScreenAwake(): () => void` asks for a screen wake lock and returns a function that lets go of it.

1. If the browser has no `navigator.wakeLock`, do nothing and return a function that does nothing.
2. Ask with `navigator.wakeLock.request("screen")`, but only while `document.visibilityState` is `"visible"`. A refusal (low battery, a policy, a hidden page) is swallowed. The tuner works without it.
3. The browser drops the lock by itself when the page is hidden. On `visibilitychange`, when the page is visible again and there is no live lock (none, or `released` is true), ask again.
4. No "request pending" flag: a request that is refused after the page came back would then block the next one. Instead, check when a lock arrives. If the caller has already let go, or a live lock is already held, release the new one at once.
5. The returned function removes the listener and releases the lock. Calling it twice is safe. A rejected `release()` is swallowed. No unhandled rejections anywhere.

## `src/hooks/use-listener.ts`

One effect next to the others: while `running` is true, `keepScreenAwake()`, with its return value as the cleanup. It depends on `running` only. `paused` does not matter: the mic is still on while the tuner rests.

## Test, `src/lib/screen-awake.test.ts`

Bun, with small fakes for `navigator.wakeLock` and `document`. Restore the real globals after each test. No DOM library. Cover: asks once and releases on stop; no wake lock support; refused request; asks again when the page is visible after the lock was dropped; does not ask when hidden or when a live lock is held; stop while the request is pending releases the lock when it arrives; two requests in flight leave exactly one live lock; nothing is asked for after stop.

## Style

Comments explain why, in plain English. No dashes in prose, no emoji. Short code.

## Done when

- `bun run check` passes.
- Report what you changed and anything you were unsure about.
