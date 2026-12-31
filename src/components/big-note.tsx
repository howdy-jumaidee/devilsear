type BigNoteProps = {
  name: string | null;
  octave: number | null;
  inTune: boolean;
  /**
   * Chord names set smaller, as in the drawing: 124px, 330px from 760px. Names
   * longer than three characters, like Cmaj7, shrink to stay on one line.
   */
  size?: "note" | "chord";
};

// From 760px the name shares the row with the card. 528px is the card, the gap
// and the page margins. The factor is one over the widest name of that length,
// measured in Geist, so no name reaches in over the card.
function chordSize(name: string | null): string {
  const length = name?.length ?? 0;
  if (length <= 1) return "text-[124px] @min-[760px]:text-[min(330px,calc((100cqw-528px)*1.1))]";
  if (length <= 2) return "text-[124px] @min-[760px]:text-[min(330px,calc((100cqw-528px)*0.67))]";
  if (length <= 3) return "text-[124px] @min-[760px]:text-[min(330px,calc((100cqw-528px)*0.49))]";
  if (length <= 5) return "text-[96px] @min-[760px]:text-[min(230px,calc((100cqw-528px)*0.33))]";
  if (length <= 7) return "text-[80px] @min-[760px]:text-[min(190px,calc((100cqw-528px)*0.26))]";
  return "text-[54px] @min-[760px]:text-[min(150px,calc((100cqw-528px)*0.18))]";
}

/**
 * The note name and its octave sub, like .note in the drawing. Ink, green when
 * in tune. With no note, the three dot SVG at 16 percent ink.
 */
export function BigNote({ name, octave, inTune, size = "note" }: BigNoteProps) {
  return (
    <div
      className={[
        "flex items-baseline leading-[0.9] font-[350] tracking-[-0.06em] whitespace-nowrap transition-colors duration-200 ease-[var(--ease-out)]",
        size === "chord" ? chordSize(name) : "text-[210px] @min-[760px]:text-[400px]",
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
