# DE-16 Start, blocked mic, no mic and error screens

Read `CLAUDE.md` and `docs/briefs/03-ui.md` first.

Other agents work at the same time on other files. Only change the files listed. Do not touch `src/lib/audio-engine.ts`. Do not add packages. Do not commit or push. Do not run git commands that change anything.

## Files

- `src/hooks/use-listener.ts`: only the `start` function and the `error` state. Nothing else in that file, another task owns the loop.
- New: `src/components/mic-problem.tsx`
- `src/routes/index.tsx`: only the error part of the `say` slot (today a red box with "Can't hear you.").

## What to build

1. **Error kinds.** `start` sets `error` to one of `"blocked"`, `"missing"`, `"insecure"` or `"other"` instead of a sentence. Blocked is a `NotAllowedError` or a message with "denied". Missing is `NotFoundError`, `OverconstrainedError` or `NotReadableError`. Insecure is when `navigator.mediaDevices` is undefined, which happens on plain http. Anything else is other. Keep the original message for other in a second field so it can be logged with `console.error`, never shown.

2. **No double start.** If `start` runs while a start is pending or the engine already runs, it returns at once. If the component unmounts while `engine.start()` is pending, stop that engine when it resolves. A second mic stream must never stay open.

3. **The words.** `mic-problem.tsx` renders the two line status, the same type as `StatusLine` (reuse it), with:
   - blocked: "Microphone is blocked" / "Allow it in the browser settings, then reload"
   - missing: "No microphone found" / "Plug one in, then try again"
   - insecure: "Needs a secure address" / "Open the https address of this page"
   - other: "Couldn't open the microphone" / "Reload the page and try again"
   It is the only thing in the `say` slot when there is an error, in every mode. Use `role="alert"` once on the wrapper. No red, no boxes, no emoji, no dashes.

4. **Try again.** Pressing the mic button while there is an error clears the error and calls `start` again.

## Done when

- Each kind shows its two lines. Test blocked in Chrome by blocking the mic for localhost, or by making `getUserMedia` reject with a `NotAllowedError` in the console. Say in your final message which kinds you saw on screen and which you only reasoned about.
- `bun run check` passes. No file over 250 lines.
