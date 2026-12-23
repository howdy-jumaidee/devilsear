/* ------------------------------ Chord Panel ----------------------------- */

const CHORD_CONFIDENCE_THRESHOLD = 0.55;

export function ChordPanel({ chord }: { chord: { label: string; confidence: number } | null }) {
  const conf = chord?.confidence ?? 0;
  const confident = !!chord && conf >= CHORD_CONFIDENCE_THRESHOLD;

  return (
    <section className="space-y-5" aria-labelledby="chord-heading">
      <div className="flex items-center justify-center gap-2">
        <h2 id="chord-heading" className="font-sans text-xl uppercase tracking-widest text-quiet">
          Chord
        </h2>
        <span className="rounded-sm border border-red/60 bg-red/10 px-2 py-0.5 font-sans text-[0.6rem] uppercase tracking-widest text-red">
          Experimental
        </span>
      </div>

      <p className="mx-auto max-w-md text-center font-sans text-sm text-quiet">
        Works best on open, ringing chords — one strum at a time. Major, minor, and 7th only.
      </p>

      <div role="status" aria-live="polite" aria-atomic="true" className="text-center">
        <div
          className={[
            "font-sans leading-none text-[6rem] sm:text-[9rem]",
            confident ? "text-red" : "text-soft/40",
          ].join(" ")}
        >
          {confident ? chord!.label : "—"}
        </div>
        <div className="mt-2 font-sans text-sm uppercase tracking-[0.3em] text-quiet">
          {confident ? "Sounds right" : chord ? "Listening…" : "Strum a chord"}
        </div>
      </div>

      <div className="mx-auto h-2 max-w-xs overflow-hidden rounded-full border border-quiet/40 bg-glass">
        <div
          className="h-full bg-red transition-all duration-200"
          style={{ width: `${Math.round(conf * 100)}%` }}
          aria-label={`Confidence ${Math.round(conf * 100)} percent`}
        />
      </div>
    </section>
  );
}
