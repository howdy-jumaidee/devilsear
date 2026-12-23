import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ChordPanel } from "../components/chord-panel";
import { Footer } from "../components/footer";
import { Header } from "../components/header";
import { ModeTabs } from "../components/mode-tabs";
import { NotePanel } from "../components/note-panel";
import { StartCard } from "../components/start-card";
import { TunerPanel } from "../components/tuner-panel";
import { useListener } from "../hooks/use-listener";
import { PRESETS, type Mode } from "../lib/presets";

export const Route = createFileRoute("/")({
  component: DevilsEarTuner,
  head: () => ({
    meta: [
      { title: "Devil's Ear — Tuner, Note & Chord" },
      {
        name: "description",
        content:
          "Tune your guitar, find the right note and chord. A browser audio tool by Johnny Devils.",
      },
    ],
  }),
});

function DevilsEarTuner() {
  const [mode, setMode] = useState<Mode>("tuner");
  const { running, paused, error, pitch, heldNote, chord, start, stop } = useListener(mode);
  const [presetId, setPresetId] = useState<string>("standard");
  const preset = useMemo(() => PRESETS.find((p) => p.id === presetId)!, [presetId]);

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:py-8">
        <Header />

        <ModeTabs mode={mode} onChange={setMode} />

        <main className="mt-5">
          {error && (
            <div
              role="alert"
              className="mb-5 rounded-md border border-red/40 bg-red/10 p-4 text-sm text-red"
            >
              <strong className="block font-sans text-base tracking-wide">Can't hear you.</strong>
              <span className="mt-1 block text-ink/80">{error}</span>
            </div>
          )}

          {!running ? (
            <StartCard onStart={start} />
          ) : (
            <>
              {mode === "tuner" && (
                <TunerPanel pitch={pitch} preset={preset} onPresetChange={setPresetId} />
              )}
              {mode === "note" && <NotePanel pitch={pitch} held={heldNote} />}
              {mode === "chord" && <ChordPanel chord={chord} />}

              {paused && (
                <p
                  role="status"
                  aria-live="polite"
                  className="mt-3 text-center font-sans text-xs uppercase tracking-[0.3em] text-quiet/70"
                >
                  Resting — play to wake
                </p>
              )}

              <div className="mt-5 flex justify-center">
                <button
                  onClick={stop}
                  className="rounded-sm border border-quiet/50 bg-transparent px-4 py-2 font-sans text-sm text-quiet transition-colors hover:bg-quiet/10"
                >
                  Stop listening
                </button>
              </div>
            </>
          )}
        </main>

        <Footer />
      </div>
    </div>
  );
}
