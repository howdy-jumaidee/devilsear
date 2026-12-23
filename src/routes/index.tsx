import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "../components/app-shell";
import { BigNote } from "../components/big-note";
import { BottomBar } from "../components/bottom-bar";
import { ChordCard, CHORD_CONFIDENCE_THRESHOLD } from "../components/chord-card";
import { MicProblem } from "../components/mic-problem";
import { NoteCard } from "../components/note-card";
import { StatusLine } from "../components/status-line";
import { TopBar } from "../components/top-bar";
import { TunerCard } from "../components/tuner-card";
import { useListener } from "../hooks/use-listener";
import { useTunerReading, type TunerReading } from "../hooks/use-tuner-reading";
import { NOTE_NAMES } from "../lib/audio-engine";
import { A4_DEFAULT, clampA4, loadA4, saveA4 } from "../lib/concert-pitch";
import { noteWords, parseChord } from "../lib/note-words";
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

/** Note mode status words, as the drawing's note screen. */
function noteStatus(held: { spoken: string; other: string | null } | null, running: boolean) {
  if (!running) return { say: "Ready", sub: "Tap the microphone to start" };
  if (!held) return { say: "Ready", sub: "Play or sing one note" };
  return { say: held.spoken, sub: held.other ?? "Held" };
}

/** Chord mode status words. A name only shows at or above the threshold. */
function chordStatus(chord: { label: string; confidence: number } | null, running: boolean) {
  if (!running) return { say: "Ready", sub: "Tap the microphone to start" };
  if (!chord) return { say: "Ready", sub: "Strum a chord" };
  const parsed = parseChord(chord.label);
  if (parsed && chord.confidence >= CHORD_CONFIDENCE_THRESHOLD) {
    return { say: parsed.spoken, sub: "Strum again to check" };
  }
  return { say: "Not sure", sub: "Play it once more" };
}

function DevilsEarTuner() {
  const [mode, setMode] = useState<Mode>("tuner");
  const [presetId, setPresetId] = useState<string>("standard");
  // Concert pitch starts at 440 and storage is read in an effect, so the
  // server-rendered HTML matches the first client render.
  const [a4, setA4] = useState<number>(A4_DEFAULT);
  useEffect(() => {
    setA4(loadA4());
  }, []);
  const changeA4 = (n: number) => {
    const next = clampA4(n);
    setA4(next);
    saveA4(next);
  };
  const { running, paused, error, pitchStore, heldNote, chord, start, stop } = useListener(
    mode,
    a4,
  );
  const preset = useMemo(() => PRESETS.find((p) => p.id === presetId)!, [presetId]);
  const reading = useTunerReading(pitchStore, preset, a4);
  const inTune = reading.state === "in";

  // The held note named for the screen: display name, octave, spoken words.
  const held = (() => {
    if (!heldNote) return null;
    const words = noteWords(NOTE_NAMES[((heldNote.midi % 12) + 12) % 12]);
    if (!words) return null;
    return {
      midi: heldNote.midi,
      name: words.display,
      octave: Math.floor(heldNote.midi / 12) - 1,
      spoken: words.spoken,
      other: words.other,
    };
  })();

  const parsedChord = chord ? parseChord(chord.label) : null;
  const chordConfident =
    parsedChord != null && chord != null && chord.confidence >= CHORD_CONFIDENCE_THRESHOLD;

  // The tuner names come from the engine with a hash (C#). Show the sharp sign
  // on screen and say "sharp" to a screen reader, not "pound". A flats tuning
  // (Half step down) shows and says the flat name instead.
  const tunerNote = reading.name ? noteWords(reading.name, preset.flats) : null;

  // Read before the status words, so a screen reader hears which note too.
  const srLabel =
    mode === "tuner" && tunerNote
      ? `${tunerNote.spoken} ${reading.octave ?? ""}`
      : mode === "note" && held
        ? `${held.spoken} ${held.octave}`
        : null;

  const words =
    mode === "tuner"
      ? tunerWords(reading, running, paused)
      : mode === "note"
        ? noteStatus(held, running)
        : chordStatus(chord, running);

  return (
    <AppShell
      tuned={mode === "tuner" && inTune}
      top={
        mode === "tuner" ? (
          <TopBar value={presetId} onChange={setPresetId} a4={a4} onA4Change={changeA4} />
        ) : mode === "note" ? (
          <TopBar label="Any instrument" a4={a4} />
        ) : (
          <TopBar label="Guitar and piano" a4={a4} />
        )
      }
      say={
        error ? (
          <MicProblem error={error} />
        ) : (
          <StatusLine say={words.say} sub={words.sub} label={srLabel} />
        )
      }
      note={
        mode === "tuner" ? (
          <BigNote
            name={tunerNote ? tunerNote.display : reading.name}
            octave={reading.octave}
            inTune={inTune}
          />
        ) : mode === "note" ? (
          <BigNote
            name={held ? held.name : null}
            octave={held ? held.octave : null}
            inTune={false}
          />
        ) : chordConfident && parsedChord ? (
          // A chord name sets smaller than a single note: 124px on the phone,
          // 330px from 760px wide, as the drawing's chord screens.
          <BigNote name={parsedChord.short} octave={null} inTune={false} size="chord" />
        ) : (
          <BigNote name={chord ? "?" : null} octave={null} inTune={false} />
        )
      }
      card={
        mode === "tuner" ? (
          <TunerCard reading={reading} preset={preset} a4={a4} />
        ) : mode === "note" ? (
          <NoteCard pitchStore={pitchStore} held={held} />
        ) : (
          <ChordCard chord={chord} />
        )
      }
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
