import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AppShell } from "../components/app-shell";
import { BigNote } from "../components/big-note";
import { BottomBar } from "../components/bottom-bar";
import { ChordPanel } from "../components/chord-panel";
import { NotePanel } from "../components/note-panel";
import { StatusLine } from "../components/status-line";
import { TopBar } from "../components/top-bar";
import { TunerCard } from "../components/tuner-card";
import { useListener } from "../hooks/use-listener";
import { useTunerReading, type TunerReading } from "../hooks/use-tuner-reading";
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

/** The status words, same as the drawing's tuner(). */
function tunerWords(reading: TunerReading, running: boolean, paused: boolean) {
  if (!running) return { say: "Ready", sub: "Tap the microphone to start" };
  if (paused) return { say: "Resting", sub: "Play to wake it" };
  if (reading.state === "idle" || reading.band == null) {
    return { say: "Ready", sub: "Play a string" };
  }
  switch (reading.band) {
    case "in":
      return { say: "In tune", sub: "Leave it there" };
    case "flat":
      return { say: "Flat", sub: "Tune up" };
    case "little-flat":
      return { say: "A little flat", sub: "Tune up" };
    case "little-sharp":
      return { say: "A little sharp", sub: "Tune down" };
    case "sharp":
      return { say: "Sharp", sub: "Tune down" };
  }
}

function DevilsEarTuner() {
  const [mode, setMode] = useState<Mode>("tuner");
  const { running, paused, error, pitchStore, heldNote, chord, start, stop } = useListener(mode);
  const [presetId, setPresetId] = useState<string>("standard");
  const preset = useMemo(() => PRESETS.find((p) => p.id === presetId)!, [presetId]);
  const reading = useTunerReading(pitchStore, preset);
  const words = tunerWords(reading, running, paused);
  const inTune = reading.state === "in";

  return (
    <AppShell
      warm={mode === "tuner" && inTune}
      top={<TopBar value={presetId} onChange={setPresetId} />}
      say={
        error ? (
          <div
            role="alert"
            className="mt-[34px] rounded-md border border-red/40 bg-red/10 p-4 text-sm text-red"
          >
            <strong className="block font-sans text-base tracking-wide">Can't hear you.</strong>
            <span className="mt-1 block text-ink/80">{error}</span>
          </div>
        ) : mode === "tuner" ? (
          <StatusLine say={words.say} sub={words.sub} />
        ) : null
      }
      note={
        mode === "tuner" ? (
          <BigNote name={reading.name} octave={reading.octave} inTune={inTune} />
        ) : mode === "note" ? (
          <NotePanel pitchStore={pitchStore} held={heldNote} />
        ) : (
          <ChordPanel chord={chord} />
        )
      }
      card={mode === "tuner" ? <TunerCard reading={reading} preset={preset} /> : null}
      bar={
        <BottomBar
          mode={mode}
          onModeChange={setMode}
          running={running}
          onStart={start}
          onStop={stop}
        />
      }
    />
  );
}
