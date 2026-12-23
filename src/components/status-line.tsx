/**
 * The two-line status, like .say in the drawing. The one aria-live region of
 * the screen: a status change is announced once, in words. `label` is read
 * before the words but not shown, so a screen reader also hears the note.
 * MicProblem turns `live` off because it wraps this in its own alert.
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
  return (
    <p
      aria-live={live ? "polite" : undefined}
      aria-atomic={live ? "true" : undefined}
      className="mt-[34px] text-[31px] leading-[1.14] font-[350] tracking-[-0.03em] @min-[760px]:mt-[60px] @min-[760px]:text-[46px]"
    >
      {label ? <span className="sr-only">{label}. </span> : null}
      {say}
      <span className="block text-quiet">{sub}</span>
    </p>
  );
}
