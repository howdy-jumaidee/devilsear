import { useEffect, useRef, useState } from "react";
import type { TunerFineStore } from "../hooks/use-tuner-reading";

const BAR_WIDTH_PX = 14;
const GAP_WIDTH_PX = 14;
const PERIOD_PX = BAR_WIDTH_PX + GAP_WIDTH_PX;
const SPEED_PX_PER_CENT = 4;
const DEADBAND_CENTS = 1;
const MAX_DT_SECONDS = 0.1;
// 28 stripes cover 784px (enough for phone and desktop cards before ResizeObserver runs).
const MIN_BAR_COUNT = 28;

type StrobeMeterProps = {
  fine: TunerFineStore;
  inTune: boolean;
  idle: boolean;
};

/**
 * Strobe view for small tuning drifts: a looping band of 14px vertical stripes
 * with 14px gaps moving right when sharp, left when flat, and standing still
 * within 1 cent of pitch or when idle. Writes transform directly to the DOM
 * inside requestAnimationFrame to avoid per-frame React renders.
 */
export function StrobeMeter({ fine, inTune, idle }: StrobeMeterProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const bandRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef(0);
  const [barCount, setBarCount] = useState(MIN_BAR_COUNT);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;

    const updateCount = (width: number) => {
      if (width <= 0) return;
      const needed = Math.max(MIN_BAR_COUNT, Math.ceil(width / PERIOD_PX) + 3);
      setBarCount((prev) => (prev === needed ? prev : needed));
    };

    updateCount(el.clientWidth);
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateCount(entry.contentRect.width);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (idle || typeof window === "undefined") return;
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    let rafId = 0;
    let lastTime: number | null = null;

    const tick = (now: number) => {
      if (lastTime != null) {
        const dt = Math.max(0, Math.min((now - lastTime) / 1000, MAX_DT_SECONDS));
        const { cents } = fine.get();
        if (cents != null && Math.abs(cents) > DEADBAND_CENTS) {
          const speed = cents * SPEED_PX_PER_CENT;
          const next = (((offsetRef.current + speed * dt) % PERIOD_PX) + PERIOD_PX) % PERIOD_PX;
          offsetRef.current = next;
          if (bandRef.current) {
            bandRef.current.style.transform = `translateX(${next}px)`;
          }
        }
      }
      lastTime = now;
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [fine, idle]);

  const barColor = inTune ? "bg-tune" : "bg-ink/70";

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="relative h-[44px] w-full overflow-hidden rounded-[10px]"
    >
      <div
        ref={bandRef}
        className={[
          "relative -left-[28px] flex h-full w-max gap-[14px] transition-opacity duration-200 will-change-transform",
          idle ? "opacity-20" : "opacity-100",
        ].join(" ")}
      >
        {Array.from({ length: barCount }, (_, i) => (
          <span
            key={i}
            className={`h-full w-[14px] flex-none transition-colors duration-200 ${barColor}`}
          />
        ))}
      </div>
    </div>
  );
}
