type BigNoteProps = {
  name: string | null;
  octave: number | null;
  inTune: boolean;
  /** Chord names set smaller, as in the drawing: 124px, 330px from 760px. */
  size?: "note" | "chord";
};

/**
 * The note name and its octave sub, like .note in the drawing. Ink, green when
 * in tune. With no note, the three dot SVG at 16 percent ink.
 */
export function BigNote({ name, octave, inTune, size = "note" }: BigNoteProps) {
  return (
    <div
      className={[
        "flex items-baseline leading-[0.9] font-[350] tracking-[-0.06em] whitespace-nowrap transition-colors duration-200 ease-[var(--ease-out)]",
        size === "chord"
          ? "text-[124px] @min-[760px]:text-[330px]"
          : "text-[210px] @min-[760px]:text-[400px]",
        inTune ? "text-tune-text" : "text-ink",
      ].join(" ")}
    >
      {name == null ? (
        <svg viewBox="0 0 120 40" aria-hidden="true" className="w-[120px] fill-ink/16">
          <circle cx="20" cy="20" r="7" />
          <circle cx="60" cy="20" r="7" />
          <circle cx="100" cy="20" r="7" />
        </svg>
      ) : (
        <>
          {/* Geist has no sharp or flat sign, so the fallback glyph is set
              smaller, lighter and raised, like a written accidental. */}
          <span>
            {name.split(/([♯♭])/).map((part, i) =>
              part === "♯" || part === "♭" ? (
                <span
                  key={i}
                  className="relative -top-[0.62em] ml-[0.02em] text-[0.5em] font-[300] tracking-normal"
                >
                  {part}
                </span>
              ) : (
                part
              ),
            )}
          </span>
          {octave != null && (
            <sub className="ml-[0.3em] align-baseline text-[0.15em] leading-none font-normal tracking-normal text-quiet">
              {octave}
            </sub>
          )}
        </>
      )}
    </div>
  );
}
