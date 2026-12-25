import { useEffect, useRef, useState } from "react";
import type { PitchStore } from "../hooks/use-listener";
import { usePitch } from "../hooks/use-pitch";

export type HeldNote = {
  midi: number;
  /** Display name with a real sharp sign, e.g. "C♯". */
  name: string;
  octave: number;
} | null;

/**
 * The note card, like the drawing's note screen: live Hz in Geist Mono on
 * the left, "held" on the right, then pills with the last four held notes,
 * newest last and filled white. The history lives in this component; a note
 * is added when the held note changes to a different one.
 */
export function NoteCard({ pitchStore, held }: { pitchStore: PitchStore; held: HeldNote }) {
  const pitch = usePitch(pitchStore, 10);
  const [history, setHistory] = useState<{ midi: number; label: string }[]>([]);
  const lastMidiRef = useRef<number | null>(null);

  useEffect(() => {
    // A release clears the last note, so playing the same note again after a
    // pause adds a new pill. A held note that only drifts does not.
    if (held == null) {
      lastMidiRef.current = null;
      return;
    }
    if (held.midi === lastMidiRef.current) return;
    lastMidiRef.current = held.midi;
    setHistory((h) => [...h, { midi: held.midi, label: `${held.name}${held.octave}` }].slice(-4));
  }, [held]);

  return (
    <div className="card-glass w-full px-[22px] pt-[22px] pb-[18px]">
      <div className="flex justify-between font-mono text-[13px] font-normal text-quiet">
        <b className="font-medium text-ink">{pitch > 0 ? `${pitch.toFixed(1)} Hz` : "\u00a0"}</b>
        <span>held</span>
      </div>
      {history.length > 0 && (
        <div className="mt-[16px] flex justify-between border-t border-hair pt-[14px]">
          {history.map((h, i) => (
            <span
              key={`${h.midi}-${i}`}
              className={[
                "h-[32px] rounded-full px-[13px] text-center text-[14px] leading-[32px]",
                i === history.length - 1
                  ? "bg-surface font-medium text-ink shadow-key"
                  : "text-quiet",
              ].join(" ")}
            >
              {h.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
