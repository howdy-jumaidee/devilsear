import { useSettled } from "../hooks/use-settled";

/** How long the words must hold still before a screen reader hears them. */
export const ANNOUNCE_SETTLE_MS = 700;

/**
 * The two-line status, like .say in the drawing. The visible words change at
 * once. A screen reader gets them from a separate hidden polite region, only
 * after they have held still for ANNOUNCE_SETTLE_MS, so a reading that
 * flickers across a band edge is not read out over and over. `label` (the
 * note) is spoken first. MicProblem turns `live` off because it wraps this
 * in its own alert.
 */
export function StatusLine({
  say,
  sub,
  label,
  live = true,
}: {
  say: string;
  sub: string;
  label?: string | null;
  live?: boolean;
}) {
  const spoken = [label, say, sub].filter(Boolean).join(". ");
  const announced = useSettled(spoken, ANNOUNCE_SETTLE_MS);

  return (
    <>
      <p className="mt-[34px] text-[31px] leading-[1.14] font-[350] tracking-[-0.03em] @min-[760px]:mt-[60px] @min-[760px]:text-[46px]">
        {say}
        <span className="block text-quiet">{sub}</span>
      </p>
      {live && (
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {announced}
        </p>
      )}
    </>
  );
}
