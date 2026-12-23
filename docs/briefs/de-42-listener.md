# DE-42 Listener bugs from DE-12

Read `CLAUDE.md` first. Neon found these in `src/hooks/use-listener.ts` during DE-12. Fix two of them.

Other agents work at the same time. Only change `src/hooks/use-listener.ts`, and in it not the `start` function or the `error` state, which DE-16 owns. You may add a test file `src/hooks/use-listener.test.ts`. Do not touch `src/lib/audio-engine.ts`. Do not change detection: the clarity gate, the RMS gates, the smoothing factors, the thresholds and the timings stay exactly as they are. Detection changes need measured scores on real recordings, which is phase 3. Do not add packages. Do not commit or push. Do not run git commands that change anything.

## Fix

1. **Switching mode keeps the old mode's state.** When `mode` changes while running, reset what belongs to the other modes: the pitch store to -1 (and notify), the held note and its ref, the chord and the smoothed chroma. Do it once per mode change, not per frame.

2. **The held note is set every frame.** In note mode, after the lock time, `setHeldNote` runs on every frame with a new object, so the page renders 60 to 120 times a second while a note is held. Only call it when the held midi changes, or when the held frequency moved by more than 1 Hz since the last call. Same timing, same values on screen.

## Leave, and list in your final message

Frame rate dependent smoothing, the 0.012 and 0.015 RMS mismatch, and the held note drifting from its name are detection behaviour. Do not change them.

## Done when

- `bun run check` passes. The file stays under 250 lines.
- In your final message, say how you checked each fix.
