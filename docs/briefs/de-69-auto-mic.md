# DE-69 The mic stays on without a tap on the mic button

Read `CLAUDE.md` first. Dee, 24 December 2026: "I don't want to tap each time for the app to work, tapping the mic button. It should work until I slide over to another feature or something."

Work only in `src/lib/mic-keeper.ts` (new), `src/lib/mic-keeper.test.ts` (new), `src/hooks/use-listener.ts`, `src/routes/index.tsx` and one attribute in `src/components/bottom-bar.tsx`. Do not touch `src/lib/audio-engine.ts`. Add no packages. Never run `bun install`. Do not commit or push, and run no git command that changes anything.

## Today

- Only a tap on the mic button opens the mic. Every page load needs that tap.
- Changing mode does not stop the mic. Keep it that way.
- Nothing listens for the page coming back, for `statechange` on the AudioContext or for `ended` on the mic track. After a locked screen or a phone call the app says it is listening but may be deaf. The way out is two taps on the mic button.

## `src/lib/mic-keeper.ts`

`createMicKeeper({ createEngine, onLive, onWanted, onError })` owns the `AudioEngine`. No React in it. Its engine type is a `Pick` of `AudioEngine` with `start`, `stop`, `ctx`, `stream` and what `AudioSource` needs. It returns `{ attach, start, stop, engine }`, where `engine()` gives the current engine or null and `attach()` adds the listeners and returns a function that removes them and closes the mic.

State: `wanted` (true from the start, false only after the user's stop), `engine`, `everLive`, `gaveUp`.

**Live** means the context state is `running` and the audio track's `readyState` is `live`. `onLive` fires only when the value changes.

**open(byUser)**
1. Create an engine and claim it before the await, so a second call never opens a second mic.
2. Call `engine.start()`. When it resolves and the engine is no longer the claimed one, stop it. Otherwise listen for `statechange` on the context and `ended` on the track, set `everLive` when live, clear `gaveUp` and the error, and report live.
3. Note: without a user gesture `ctx.resume()` inside `engine.start()` can stay pending forever, so `start()` never settles although `engine.ctx` and `engine.stream` are set. The next gesture calls `engine.ctx.resume()`, which lets it finish.
4. If it fails: stop the engine, drop the claim. When `byUser`, report `classifyMicError(e)` and set `gaveUp`, so later taps around the app do not ask again and again. When automatic, stay silent and wait for the next gesture.

**revive()**, for an engine that exists but is not well
- `engine.ctx` is null: the permission question is still open. Do nothing.
- Track ended: close and open again.
- Otherwise call `ctx.resume()` and swallow a rejection. Set one timer (1000 ms, not restarted by later calls). When it fires, and the page is visible, the mic is wanted, the same engine is current and it is still not well, close it and open again, once. No loops.

**Triggers, while attached**
- Attach: if the page is visible and `navigator.permissions.query({ name: "microphone" })` says `granted`, open automatically. A missing API, a rejection or any other state means wait for a gesture. Never raise the permission question without a gesture.
- `pointerup`, `touchend` and `click` on `document`, capture phase: if wanted, not `gaveUp` and not live, open (byUser) or revive. Those are the events that count as a gesture on touch; `pointerdown` does not. Ignore events from inside `[data-mic-button]`: the button handles its own click, and a mic that starts on `pointerup` would be stopped again by the `click` that follows.
- `visibilitychange` to visible, and `pageshow` on `window`: if wanted, and there is an engine that is not live or whose track is `muted`, revive. With no engine, open automatically if `everLive` or permission is granted. A healthy mic is left alone. `muted` counts only here, never on a tap: a mic muted in hardware must not restart on each tap.
- Context `statechange`: report live. If the state is not `running`, wanted and visible, call `ctx.resume()` once and swallow a rejection. No reopening here, a phone call may be going on.
- Track `ended`: report live. If wanted and visible, close and open automatically. If hidden, the return handles it.

**Mind the await.** After the permission query, check again that it is attached, wanted, visible and has no engine. `visibilitychange` and `pageshow` often come together.

**start()** (the button): wanted, clear `gaveUp` and the error, then open (byUser) or revive.
**stop()** (the button): not wanted, close the engine and clear the timer. No trigger opens the mic after this until `start()`.

Closing an engine removes its listeners first.

## `src/hooks/use-listener.ts`

Use the keeper in place of `engineRef` and today's `start` and `stop`. `running` is the keeper's live value. Return `wanted` too. When live goes false: `setPaused(false)` and `core.resetAll()`, so no old note stays on screen. Attach in an effect with its return value as cleanup. `createListenerCore` and all detection stay exactly as they are. Changing mode or concert pitch must not touch the keeper.

## Copy, `src/routes/index.tsx`

The line when the mic is not running, in all three modes:
- wanted: "Tap anywhere to start"
- stopped by the user: "Tap the microphone to start"

One small helper, not three copies.

## `src/components/bottom-bar.tsx`

`data-mic-button` on the mic button. Nothing else.

## Tests

Write the test first and see it fail. Bun with small fakes, as in `src/lib/screen-awake.test.ts`: `document`, `window`, `navigator`, and an engine with a fake context and track. Put the real globals back after each test. No DOM library. Cover at least:

1. Opens on attach when granted. Does not when the state is `prompt`, the API is missing, or the page is hidden.
2. The first tap opens. Several events from one tap open one mic.
3. A tap on the mic button is ignored by the document listener.
4. A start that hangs on a suspended context finishes on the next tap, with the same engine.
5. Coming back: a healthy mic is left alone, a suspended one resumes, one that will not resume is opened again exactly once, an ended track opens a new one.
6. `visibilitychange` and `pageshow` together open one mic.
7. After stop, neither a tap nor coming back opens the mic. `start()` does.
8. A failed automatic open is silent and the next tap tries again. A failed tap reports the error and later taps do not ask again. `start()` does.
9. Taps with a live mic, muted track included, change nothing.
10. Detach removes every listener and stops the mic, also one that is still opening.

## Style

Comments explain why, in plain English, short. No dashes in prose, no emoji.

## Done when

- `bun run check` passes.
- Report what you changed and anything you were unsure about.
