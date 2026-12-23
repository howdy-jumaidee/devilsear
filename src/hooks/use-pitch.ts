import { useEffect, useState } from "react";
import type { PitchStore } from "./use-listener";

/**
 * Mirrors a pitch store into React state at most `hz` times per second.
 * Uses leading + trailing throttling so the first pitch shows immediately
 * and a stop or drop to silence is never lost.
 */
export function usePitch(store: PitchStore, hz = 10): number {
  const [pitch, setPitch] = useState<number>(() => store.get());

  useEffect(() => {
    const intervalMs = hz > 0 ? 1000 / hz : 0;
    let lastUpdate = -Infinity;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const commit = (value: number) => {
      lastUpdate = performance.now();
      setPitch(value);
    };

    setPitch(store.get());

    const unsubscribe = store.subscribe((next) => {
      const now = performance.now();
      const elapsed = now - lastUpdate;
      if (elapsed >= intervalMs) {
        if (timer != null) {
          clearTimeout(timer);
          timer = null;
        }
        commit(next);
      } else if (timer == null) {
        timer = setTimeout(() => {
          timer = null;
          commit(store.get());
        }, intervalMs - elapsed);
      }
    });

    return () => {
      unsubscribe();
      if (timer != null) clearTimeout(timer);
    };
  }, [store, hz]);

  return pitch;
}
