import type { ChordGuess } from "../lib/chord-model";
import { chordOnScreen } from "../lib/note-words";

/** Below this confidence the engine is not sure, and no chord name is shown. */
export const CHORD_CONFIDENCE_THRESHOLD = 0.55;

/**
 * The chord card, like .list in the drawing. A confident chord gets its short
 * name, the root line, any other names for the same notes and one row per chord
 * tone with a round pitch badge, the first badge dark. Below the threshold the card says only that there is
 * not enough to name a chord, and no name is shown anywhere.
 */
export function ChordCard({ chord }: { chord: ChordGuess | null }) {
  if (chord == null) return null;

  const parsed = chordOnScreen(chord);
  if (parsed == null || chord.confidence < CHORD_CONFIDENCE_THRESHOLD) {
    return (
      <div className="card-glass w-full px-[20px] py-[18px]">
        <p className="text-[13px] text-quiet">Not enough to name a chord</p>
      </div>
    );
  }

  return (
    <div className="card-glass w-full px-[20px] py-[18px]">
      <h3 className="text-[15px] font-medium tracking-[-0.01em]">{parsed.short}</h3>
      <div className="mt-[2px] mb-[14px] text-[13px] text-quiet">
        <p>
          {parsed.root} is the root{parsed.bass && `, ${parsed.bass} is in the bass`}
        </p>
        {parsed.also.length > 0 && <p>Same notes as {parsed.also.join(", ")}</p>}
      </div>
      {parsed.tones.map((tone, i) => (
        <div key={tone.interval} className="flex items-center gap-[13px] py-[5px] text-[14px]">
          <span
            aria-hidden="true"
            className={[
              "grid h-[34px] w-[34px] place-items-center rounded-full text-[13px] font-medium",
              i === 0 ? "bg-ink text-on-ink" : "bg-surface text-ink shadow-key",
            ].join(" ")}
          >
            {tone.pitch}
          </span>
          {tone.interval}
        </div>
      ))}
    </div>
  );
}
