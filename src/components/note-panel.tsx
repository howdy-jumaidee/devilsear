import type { PitchStore } from "../hooks/use-listener";
import { usePitch } from "../hooks/use-pitch";
import { freqToNote, NOTE_NAMES } from "../lib/audio-engine";

/* ------------------------------ Note Panel ------------------------------ */

export function NotePanel({
  pitchStore,
  held,
}: {
  pitchStore: PitchStore;
  held: { midi: number; freq: number } | null;
}) {
  const pitch = usePitch(pitchStore, 10);
  const live = pitch > 0 ? freqToNote(pitch) : null;
  const holdNote = held
    ? {
        name: NOTE_NAMES[(held.midi + 1200) % 12],
        octave: Math.floor(held.midi / 12) - 1,
        freq: held.freq,
      }
    : null;

  return (
    <section className="space-y-6 text-center" aria-labelledby="note-heading">
      <h2 id="note-heading" className="sr-only">
        Note identifier
      </h2>

      <div>
        <div className="font-sans text-xs uppercase tracking-[0.3em] text-quiet">Live pitch</div>
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={[
            "mt-2 font-sans text-[7rem] leading-none sm:text-[10rem]",
            live ? "text-red-text" : "text-soft/40",
          ].join(" ")}
        >
          {live ? live.name : "—"}
          {live && (
            <sub className="ml-1 font-sans text-3xl align-baseline text-quiet">{live.octave}</sub>
          )}
        </div>
        <div className="font-sans text-sm text-quiet">
          {live ? `${pitch.toFixed(1)} Hz` : "Sing or play a single note"}
        </div>
      </div>

      <div className="mx-auto max-w-md rounded-md border border-quiet/40 bg-glass/70 p-5">
        <div className="font-sans text-xs uppercase tracking-[0.3em] text-quiet">Held note</div>
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="mt-1 font-sans text-5xl text-red"
        >
          {holdNote ? (
            <>
              {holdNote.name}
              <sub className="ml-1 font-sans text-xl align-baseline text-quiet">
                {holdNote.octave}
              </sub>
            </>
          ) : (
            <span className="text-quiet/40">—</span>
          )}
        </div>
        <p className="mt-2 font-sans text-xs text-quiet">
          The steadiest note you've been holding. Vibrato won't shake it.
        </p>
      </div>
    </section>
  );
}
