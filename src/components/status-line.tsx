/**
 * The two-line status, like .say in the drawing. The one aria-live region of
 * the screen: a status change is announced once, in words.
 */
export function StatusLine({ say, sub }: { say: string; sub: string }) {
  return (
    <p
      aria-live="polite"
      className="mt-[34px] text-[31px] leading-[1.14] font-[350] tracking-[-0.03em] @min-[760px]:mt-[60px] @min-[760px]:text-[46px]"
    >
      {say}
      <span className="block text-quiet">{sub}</span>
    </p>
  );
}
