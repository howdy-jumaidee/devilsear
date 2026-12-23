import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AudioEngine,
  autoCorrelate,
  bestChord,
  CLARITY_MIN,
  computeChroma,
  freqToNote,
  noteToFreq,
  NOTE_NAMES,
} from "../lib/audio-engine";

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

type Mode = "tuner" | "note" | "chord";

type Preset = { id: string; name: string; strings: { label: string; midi: number }[] };

const PRESETS: Preset[] = [
  {
    id: "standard",
    name: "Standard",
    strings: [
      { label: "E", midi: 40 },
      { label: "A", midi: 45 },
      { label: "D", midi: 50 },
      { label: "G", midi: 55 },
      { label: "B", midi: 59 },
      { label: "e", midi: 64 },
    ],
  },
  {
    id: "dropd",
    name: "Drop D",
    strings: [
      { label: "D", midi: 38 },
      { label: "A", midi: 45 },
      { label: "D", midi: 50 },
      { label: "G", midi: 55 },
      { label: "B", midi: 59 },
      { label: "e", midi: 64 },
    ],
  },
  {
    id: "openg",
    name: "Open G",
    strings: [
      { label: "D", midi: 38 },
      { label: "G", midi: 43 },
      { label: "D", midi: 50 },
      { label: "G", midi: 55 },
      { label: "B", midi: 59 },
      { label: "d", midi: 62 },
    ],
  },
  { id: "chroma", name: "Chromatic", strings: [] },
];

function DevilsEarTuner() {
  const [mode, setMode] = useState<Mode>("tuner");
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const engineRef = useRef<AudioEngine | null>(null);
  const rafRef = useRef<number | null>(null);
  // Time-based silence tracking: everything the loop bails on after N seconds
  // uses wall-clock durations so 60Hz and 120Hz displays behave identically.
  const lastSignalAtRef = useRef<number>(0);

  const [pitch, setPitch] = useState<number>(-1);
  const smoothedPitchRef = useRef<number>(-1);
  const [presetId, setPresetId] = useState<string>("standard");
  const preset = useMemo(() => PRESETS.find((p) => p.id === presetId)!, [presetId]);

  // Note-mode: hold strongest recent note (time-based lock + vibrato tolerance).
  const holdRef = useRef<{ midi: number; freq: number; startTs: number }>({
    midi: -1,
    freq: -1,
    startTs: 0,
  });
  const [heldNote, setHeldNote] = useState<{ midi: number; freq: number } | null>(null);

  // Chord mode
  const chromaSmoothedRef = useRef<number[]>(new Array(12).fill(0));
  const [chord, setChord] = useState<{ label: string; confidence: number } | null>(null);

  const start = useCallback(async () => {
    setError(null);
    try {
      const engine = new AudioEngine();
      await engine.start();
      engineRef.current = engine;
      setRunning(true);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/denied|NotAllowed/i.test(msg)) {
        setError(
          "Microphone permission denied. Click the lock icon in your browser's address bar, allow microphone access for this page, and refresh.",
        );
      } else if (/NotFound|NotReadable/i.test(msg)) {
        setError("No microphone found. Plug one in and try again.");
      } else {
        setError(`Couldn't open the mic: ${msg}`);
      }
    }
  }, []);

  const stop = useCallback(() => {
    engineRef.current?.stop();
    engineRef.current = null;
    setRunning(false);
    setPaused(false);
    lastSignalAtRef.current = 0;
    setPitch(-1);
    smoothedPitchRef.current = -1;
    holdRef.current = { midi: -1, freq: -1, startTs: 0 };
    setHeldNote(null);
    setChord(null);
    chromaSmoothedRef.current = new Array(12).fill(0);
  }, []);

  // Main animation loop (with idle auto-pause)
  useEffect(() => {
    if (!running) return;

    // Paused: run a light-touch RMS check a few times per second and resume
    // the full rAF loop as soon as sound crosses the gate again. The mic
    // stream stays live — this only cuts the per-frame detection work.
    if (paused) {
      const iv = setInterval(() => {
        const engine = engineRef.current;
        const buf = engine?.getTimeDomain();
        if (!buf) return;
        let rms = 0;
        for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
        rms = Math.sqrt(rms / buf.length);
        if (rms > 0.012) {
          // Reset transient state so resume doesn't glitch the needle.
          lastSignalAtRef.current = performance.now();
          smoothedPitchRef.current = -1;
          setPaused(false);
        }
      }, 250);
      return () => clearInterval(iv);
    }

    // Time thresholds (ms) — behavior at 60Hz matches the previous frame
    // counters; 120Hz displays now behave identically because we no longer
    // count frames.
    const IDLE_PAUSE_MS = 20_000;
    const NOTE_RELEASE_MS = 2_000;
    const CHORD_DECAY_MS = 130;
    const CHORD_CLEAR_MS = 1_500;
    const HOLD_LOCK_MS = 100;
    // Same-note tolerance for the held-note lock: ±0.6 semitones so light
    // vibrato / bends that cross a MIDI boundary don't reset the hold.
    const HOLD_TOLERANCE_SEMITONES = 0.6;

    lastSignalAtRef.current = performance.now();

    const loop = () => {
      const engine = engineRef.current;
      if (!engine) return;
      const now = performance.now();

      let sawSignal = false;

      if (mode === "tuner" || mode === "note") {
        const buf = engine.getTimeDomain();
        if (buf) {
          const { freq: f, clarity } = autoCorrelate(buf, engine.sampleRate);
          // Clarity gate: reject noise-flicker where NSDF has no clear peak.
          if (f > 0 && clarity >= CLARITY_MIN) {
            sawSignal = true;
            // Note mode keeps heavier smoothing (steady-note focus);
            // tuner is lighter so the needle feels snappy.
            const smoothing = mode === "note" ? 0.85 : 0.5;
            if (smoothedPitchRef.current > 0) {
              smoothedPitchRef.current = smoothedPitchRef.current * smoothing + f * (1 - smoothing);
            } else {
              smoothedPitchRef.current = f;
            }
            setPitch(smoothedPitchRef.current);

            if (mode === "note") {
              const smoothed = smoothedPitchRef.current;
              const { midi } = freqToNote(smoothed);
              const hold = holdRef.current;
              // Vibrato-tolerant lock: keep the current hold as long as the
              // detected pitch stays within ±0.6 semitones of the hold's
              // center frequency, even if the rounded MIDI differs.
              const withinTolerance =
                hold.startTs > 0 &&
                hold.freq > 0 &&
                Math.abs(12 * Math.log2(smoothed / hold.freq)) <= HOLD_TOLERANCE_SEMITONES;
              if (withinTolerance) {
                // Nudge the center slightly toward the new sample so slow
                // drift is tracked, but keep midi/startTs pinned.
                hold.freq = hold.freq * 0.9 + smoothed * 0.1;
              } else {
                hold.midi = midi;
                hold.freq = smoothed;
                hold.startTs = now;
              }
              if (now - hold.startTs >= HOLD_LOCK_MS) {
                setHeldNote({ midi: hold.midi, freq: hold.freq });
              }
            }
          } else {
            // No confident pitch: drop the reading immediately so the needle
            // eases back to center instead of freezing on a stale value.
            if (smoothedPitchRef.current > 0) {
              setPitch(-1);
              smoothedPitchRef.current = -1;
            }
            if (mode === "note") {
              const silenceMs = now - lastSignalAtRef.current;
              if (silenceMs > NOTE_RELEASE_MS) {
                if (holdRef.current.midi !== -1) {
                  holdRef.current = { midi: -1, freq: -1, startTs: 0 };
                }
                setHeldNote((h) => (h ? null : h));
              }
            }
          }
        }
      } else if (mode === "chord") {
        const spec = engine.getFrequencyData();
        const timeBuf = engine.getTimeDomain();
        let rms = 0;
        if (timeBuf) {
          for (let i = 0; i < timeBuf.length; i++) rms += timeBuf[i] * timeBuf[i];
          rms = Math.sqrt(rms / timeBuf.length);
        }
        if (spec && rms > 0.015) {
          sawSignal = true;
          const chroma = computeChroma(spec, engine.sampleRate, engine.fftSize);
          const s = chromaSmoothedRef.current;
          for (let i = 0; i < 12; i++) s[i] = s[i] * 0.7 + chroma[i] * 0.3;
          const guess = bestChord(s);
          if (guess) setChord(guess);
        } else {
          const silenceMs = now - lastSignalAtRef.current;
          const s = chromaSmoothedRef.current;
          // Short silence (~130ms): decay smoothing toward zero so the next
          // strum starts clean.
          if (silenceMs > CHORD_DECAY_MS) {
            for (let i = 0; i < 12; i++) s[i] *= 0.85;
          }
          // Sustained silence (~1.5s): clear any stale chord display.
          if (silenceMs > CHORD_CLEAR_MS) {
            for (let i = 0; i < 12; i++) s[i] = 0;
            setChord((c) => (c ? null : c));
          }
        }
      }

      // Idle auto-pause: ~20s of continuous silence -> drop to low-power watcher.
      if (sawSignal) {
        lastSignalAtRef.current = now;
      } else if (now - lastSignalAtRef.current > IDLE_PAUSE_MS) {
        setPaused(true);
        return; // stop scheduling frames; effect will re-run in paused branch
      }

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [running, mode, paused]);

  useEffect(() => () => engineRef.current?.stop(), []);

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:py-8">
        <Header />

        <Tabs mode={mode} onChange={setMode} />

        <main className="mt-5">
          {error && (
            <div
              role="alert"
              className="mb-5 rounded-md border border-accent-amber/40 bg-accent-amber/10 p-4 text-sm text-accent-amber"
            >
              <strong className="block font-display text-base tracking-wide">
                Can't hear you.
              </strong>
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
                  className="mt-3 text-center font-vintage text-xs uppercase tracking-[0.3em] text-muted-ink/70"
                >
                  Resting — play to wake
                </p>
              )}

              <div className="mt-5 flex justify-center">
                <button
                  onClick={stop}
                  className="rounded-sm border border-muted-ink/50 bg-transparent px-4 py-2 font-vintage text-sm text-muted-ink transition-colors hover:bg-muted-ink/10"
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

function Header() {
  return (
    <header className="text-center">
      <h1 className="font-display text-4xl leading-none text-accent-amber sm:text-5xl">
        Devil&apos;s&nbsp;Ear
      </h1>
    </header>
  );
}

function Tabs({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const tabs: { id: Mode; label: string; hint?: string }[] = [
    { id: "tuner", label: "Tuner" },
    { id: "note", label: "Note" },
    { id: "chord", label: "Chord", hint: "exp." },
  ];
  return (
    <nav
      className="mt-5 flex items-stretch justify-center gap-0 border-y-2 border-double border-muted-ink/60"
      role="tablist"
      aria-label="Modes"
    >
      {tabs.map((t, i) => {
        const active = mode === t.id;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={[
              "relative flex-1 px-3 py-2.5 font-display text-sm uppercase tracking-widest transition-colors sm:text-base",
              "focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-accent-amber",
              active
                ? "bg-accent-amber text-primary-foreground"
                : "text-muted-ink hover:bg-muted-ink/10",
              i > 0 ? "border-l border-muted-ink/40" : "",
            ].join(" ")}
          >
            {t.label}
            {t.hint && (
              <span className="ml-2 rounded-sm border border-current/60 px-1 font-vintage text-[0.55rem] uppercase tracking-widest align-middle">
                {t.hint}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

function StartCard({ onStart }: { onStart: () => void }) {
  return (
    <div className="rounded-md border border-muted-ink/40 bg-card/60 p-8 text-center shadow-[inset_0_0_60px_oklch(0.35_0.05_55_/_0.08)]">
      <h2 className="font-display text-3xl text-ink">Strike a note, Partner.</h2>
      <p className="mx-auto mt-3 max-w-md font-serif text-sm text-muted-ink">
        Everything runs in your browser. No recording, no uploads. Grant mic access and pluck a
        string.
      </p>
      <button
        onClick={onStart}
        className="mt-6 inline-flex items-center justify-center rounded-sm border-2 border-accent-amber bg-transparent px-6 py-3 font-display text-lg uppercase tracking-widest text-accent-amber transition-all hover:scale-[1.02] hover:bg-accent-amber hover:text-primary-foreground active:scale-[0.98] active:border-accent-rust active:bg-accent-rust active:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-hot"
      >
        Turn on the mic
      </button>
    </div>
  );
}

/* ------------------------------ Tuner Panel ------------------------------ */

function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function TunerPanel({
  pitch,
  preset,
  onPresetChange,
}: {
  pitch: number;
  preset: Preset;
  onPresetChange: (id: string) => void;
}) {
  // Determine target note
  const detected = pitch > 0 ? freqToNote(pitch) : null;

  // Hysteresis: keep the previously locked target unless another string is
  // clearly closer (by > ~1.5 semitones margin), so a string being tuned far
  // from pitch doesn't flip mid-tune to a neighbor.
  const lockedTargetRef = useRef<number | null>(null);
  // Reset lock when preset changes.
  useEffect(() => {
    lockedTargetRef.current = null;
  }, [preset.id]);

  let targetMidi: number | null = null;
  if (detected) {
    if (preset.id === "chroma") {
      targetMidi = detected.midi;
    } else {
      const detectedPos = detected.midi + detected.cents / 100;
      let nearest = preset.strings[0];
      let nearestDist = Infinity;
      for (const s of preset.strings) {
        const d = Math.abs(detectedPos - s.midi);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = s;
        }
      }
      const locked = lockedTargetRef.current;
      const lockedStillValid = locked != null && preset.strings.some((s) => s.midi === locked);
      if (!lockedStillValid) {
        lockedTargetRef.current = nearest.midi;
        targetMidi = nearest.midi;
      } else {
        const lockedDist = Math.abs(detectedPos - locked!);
        // Switch only if the new candidate is clearly closer.
        if (lockedDist - nearestDist > 1.5) {
          lockedTargetRef.current = nearest.midi;
          targetMidi = nearest.midi;
        } else {
          targetMidi = locked!;
        }
      }
    }
  }

  let rawCents = 0;
  let displayName = "—";
  let displayOctave: number | string = "";
  if (detected && targetMidi != null) {
    const targetFreq = noteToFreq(targetMidi);
    rawCents = 1200 * Math.log2(pitch / targetFreq);
    const targetName = NOTE_NAMES[(targetMidi + 1200) % 12];
    const octave = Math.floor(targetMidi / 12) - 1;
    displayName = targetName;
    displayOctave = octave;
  } else if (detected) {
    displayName = detected.name;
    displayOctave = detected.octave;
  }

  // Light median-of-3 on cents to reject single-frame outliers. No EMA on
  // top — the needle spring already smooths visually, and stacked smoothing
  // was making the meter feel over-damped.
  const centsHistoryRef = useRef<number[]>([]);

  let cents: number | null = null;
  if (detected && targetMidi != null) {
    const h = centsHistoryRef.current;
    h.push(rawCents);
    if (h.length > 3) h.shift();
    const med = median(h);
    cents = Math.max(-50, Math.min(50, Math.round(med)));
  } else {
    // No active detection: clear history so the next note starts clean, and
    // let the meter rest at 0 (needle eases to center) instead of freezing
    // on the last reading.
    centsHistoryRef.current = [];
  }

  const inTune = detected && cents != null && Math.abs(cents) <= 5;

  return (
    <section aria-labelledby="tuner-heading" className="space-y-4">
      <h2 id="tuner-heading" className="sr-only">
        Tuner
      </h2>

      <PresetSelector value={preset.id} onChange={onPresetChange} />

      <VuMeter
        cents={cents}
        inTune={!!inTune}
        noteName={displayName}
        noteOctave={displayOctave}
        active={!!detected}
        hz={detected ? pitch : null}
      />

      {preset.id !== "chroma" && (
        <StringDots preset={preset} detectedMidi={detected?.midi ?? null} />
      )}
    </section>
  );
}

function PresetSelector({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {PRESETS.map((p) => {
        const active = p.id === value;
        return (
          <button
            key={p.id}
            onClick={() => onChange(p.id)}
            className={[
              "rounded-sm border px-3 py-1.5 font-vintage text-xs uppercase tracking-widest transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-amber",
              active
                ? "border-accent-amber bg-accent-amber text-primary-foreground"
                : "border-muted-ink/50 text-muted-ink hover:bg-muted-ink/10",
            ].join(" ")}
          >
            {p.name}
          </button>
        );
      })}
    </div>
  );
}

function StringDots({ preset, detectedMidi }: { preset: Preset; detectedMidi: number | null }) {
  return (
    <div className="flex justify-center gap-2">
      {preset.strings.map((s, i) => {
        const on = detectedMidi === s.midi;
        return (
          <div
            key={i}
            className={[
              "flex h-8 w-8 items-center justify-center rounded-full border-2 font-display text-sm transition-colors",
              on ? "border-amber-hot bg-amber-hot text-ink" : "border-muted-ink/40 text-muted-ink",
            ].join(" ")}
          >
            {s.label}
          </div>
        );
      })}
    </div>
  );
}

/* --------------------- Vintage tube-amp VU meter ------------------------ */

function VuMeter({
  cents,
  inTune,
  noteName,
  noteOctave,
  active,
  hz,
}: {
  cents: number | null;
  inTune: boolean;
  noteName: string;
  noteOctave: number | string;
  active: boolean;
  hz: number | null;
}) {
  // Needle angle: -50 cents => -45deg, +50 cents => +45deg. Clamp.
  const targetAngle = cents == null ? 0 : Math.max(-45, Math.min(45, (cents / 50) * 45));

  // Damped needle (spring settle). Skip animation for reduced-motion users.
  const [angle, setAngle] = useState(0);
  useEffect(() => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setAngle(targetAngle);
      return;
    }
    let raf = 0;
    let current = angle;
    let velocity = 0;
    const stiffness = 0.14;
    const damping = 0.72;
    const step = () => {
      const force = (targetAngle - current) * stiffness;
      velocity = (velocity + force) * damping;
      current = current + velocity;
      setAngle(current);
      if (Math.abs(velocity) > 0.02 || Math.abs(targetAngle - current) > 0.1) {
        raf = requestAnimationFrame(step);
      } else {
        setAngle(targetAngle);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetAngle]);

  const noteColor = active
    ? inTune
      ? "var(--amber-hot)"
      : "var(--ink)"
    : "oklch(0.6 0.03 60 / 0.4)";

  const statusText = !active
    ? "Play a string"
    : inTune
      ? "In tune"
      : cents != null
        ? `${cents > 0 ? "+" : ""}${cents} cents ${cents > 0 ? "sharp" : "flat"}`
        : "Play a string";

  return (
    <div className="mx-auto w-full max-w-md">
      {/* Faceplate */}
      <div
        className={[
          "relative rounded-md border-2 p-4 transition-colors",
          "shadow-[0_2px_0_rgba(0,0,0,0.15),inset_0_1px_0_rgba(255,255,255,0.5),inset_0_-14px_28px_rgba(0,0,0,0.12)]",
          inTune ? "border-amber-hot/70" : "border-muted-ink/60",
        ].join(" ")}
        style={{
          background: inTune
            ? "radial-gradient(ellipse at 50% 30%, rgba(218,65,67,0.14) 0%, rgba(237,232,222,0.9) 55%, rgba(237,232,222,0.95) 100%)"
            : "radial-gradient(ellipse at 50% 30%, rgba(237,232,222,0.95) 0%, rgba(220,214,200,0.95) 100%)",
        }}
      >
        {/* corner rivets */}
        <span className="absolute left-2 top-2 h-1.5 w-1.5 rounded-full bg-muted-ink/50 shadow-[inset_0_1px_1px_rgba(0,0,0,0.4)]" />
        <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-muted-ink/50 shadow-[inset_0_1px_1px_rgba(0,0,0,0.4)]" />
        <span className="absolute left-2 bottom-2 h-1.5 w-1.5 rounded-full bg-muted-ink/50 shadow-[inset_0_1px_1px_rgba(0,0,0,0.4)]" />
        <span className="absolute right-2 bottom-2 h-1.5 w-1.5 rounded-full bg-muted-ink/50 shadow-[inset_0_1px_1px_rgba(0,0,0,0.4)]" />

        {/* Big note readout — the main event */}
        <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
          <div className="text-center">
            <div
              className="font-display leading-none transition-colors"
              style={{
                color: noteColor,
                fontSize: "clamp(3.5rem, 14vw, 5.5rem)",
                textShadow: inTune ? "0 0 24px rgba(218,65,67,0.55)" : "0 1px 0 rgba(0,0,0,0.08)",
              }}
            >
              {noteName}
              {active && noteOctave !== "" && (
                <sub className="ml-1 font-vintage text-base tracking-normal align-baseline text-muted-ink">
                  {noteOctave}
                </sub>
              )}
            </div>
            {active && inTune && (
              <div className="mt-0.5 inline-block rounded-sm border border-amber-hot/70 bg-amber-hot/10 px-1.5 py-0.5 font-vintage text-[0.55rem] uppercase tracking-[0.3em] text-amber-hot">
                In Tune
              </div>
            )}
          </div>
        </div>

        {/* Meter arc SVG */}
        <svg viewBox="0 0 200 120" className="mt-24 h-auto w-full" aria-hidden="true">
          {/* subtle glass highlight */}
          <defs>
            <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(255,255,255,0.35)" />
              <stop offset="60%" stopColor="rgba(255,255,255,0)" />
            </linearGradient>
            <radialGradient id="glow" cx="50%" cy="100%" r="60%">
              <stop offset="0%" stopColor="rgba(218,65,67,0.45)" />
              <stop offset="70%" stopColor="rgba(218,65,67,0)" />
            </radialGradient>
          </defs>

          {inTune && <rect x="0" y="0" width="200" height="120" fill="url(#glow)" />}

          {/* tick marks */}
          {Array.from({ length: 21 }).map((_, i) => {
            const t = (i - 10) / 10; // -1..1
            const a = (t * 45 * Math.PI) / 180;
            const r1 = 92;
            const isCenter = i === 10;
            const isMajor = i % 5 === 0;
            const r2 = isCenter ? 70 : isMajor ? 76 : 82;
            const cx = 100 + Math.sin(a) * r1;
            const cy = 112 - Math.cos(a) * r1;
            const cx2 = 100 + Math.sin(a) * r2;
            const cy2 = 112 - Math.cos(a) * r2;
            return (
              <line
                key={i}
                x1={cx}
                y1={cy}
                x2={cx2}
                y2={cy2}
                stroke={isCenter ? "var(--accent-amber)" : "var(--ink)"}
                strokeWidth={isCenter ? 2 : isMajor ? 1.2 : 0.6}
                opacity={isCenter ? 1 : isMajor ? 0.85 : 0.55}
                strokeLinecap="round"
              />
            );
          })}

          {/* scale labels */}
          <text
            x="18"
            y="108"
            fontSize="6"
            fill="var(--muted-ink)"
            fontFamily="Barlow"
            letterSpacing="1"
          >
            −50
          </text>
          <text
            x="168"
            y="108"
            fontSize="6"
            fill="var(--muted-ink)"
            fontFamily="Barlow"
            letterSpacing="1"
          >
            +50
          </text>
          <text
            x="100"
            y="60"
            fontSize="5"
            fill="var(--muted-ink)"
            fontFamily="Barlow"
            letterSpacing="2"
            textAnchor="middle"
          >
            CENTS
          </text>

          {/* Needle */}
          <g
            style={{
              transform: `rotate(${angle}deg)`,
              transformOrigin: "100px 112px",
              transition: "none",
              filter: inTune
                ? "drop-shadow(0 0 8px rgba(218,65,67,0.85))"
                : "drop-shadow(0 1px 1px rgba(0,0,0,0.35))",
            }}
          >
            <polygon points="99.4,112 100.6,112 100.15,26 99.85,26" fill="var(--ink)" />
            <polygon
              points="99.85,26 100.15,26 100,18"
              fill={inTune ? "var(--amber-hot)" : "var(--accent-amber)"}
            />
          </g>

          {/* pivot cap */}
          <circle cx="100" cy="112" r="6" fill="var(--ink)" />
          <circle cx="100" cy="112" r="3" fill="var(--muted-ink)" />
          <circle cx="100" cy="110.5" r="1" fill="rgba(255,255,255,0.5)" />

          {/* glass highlight */}
          <rect x="0" y="0" width="200" height="60" fill="url(#glass)" opacity="0.5" />
        </svg>

        {/* Status line */}
        <div role="status" aria-live="polite" className="mt-1 text-center">
          <div className="font-vintage text-xs uppercase tracking-[0.3em] text-muted-ink">
            {statusText}
          </div>
          {active && hz != null && (
            <div className="font-vintage text-[0.65rem] text-muted-ink/70">{hz.toFixed(1)} Hz</div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Note Panel ------------------------------ */

function NotePanel({
  pitch,
  held,
}: {
  pitch: number;
  held: { midi: number; freq: number } | null;
}) {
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
        <div className="font-vintage text-xs uppercase tracking-[0.3em] text-muted-ink">
          Live pitch
        </div>
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="mt-2 font-display text-[7rem] leading-none text-accent-rust sm:text-[10rem]"
          style={{ color: live ? undefined : "oklch(0.6 0.03 60 / 0.4)" }}
        >
          {live ? live.name : "—"}
          {live && (
            <sub className="ml-1 font-vintage text-3xl align-baseline text-muted-ink">
              {live.octave}
            </sub>
          )}
        </div>
        <div className="font-vintage text-sm text-muted-ink">
          {live ? `${pitch.toFixed(1)} Hz` : "Sing or play a single note"}
        </div>
      </div>

      <div className="mx-auto max-w-md rounded-md border border-muted-ink/40 bg-card/70 p-5">
        <div className="font-vintage text-xs uppercase tracking-[0.3em] text-muted-ink">
          Held note
        </div>
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="mt-1 font-display text-5xl text-accent-amber"
        >
          {holdNote ? (
            <>
              {holdNote.name}
              <sub className="ml-1 font-vintage text-xl align-baseline text-muted-ink">
                {holdNote.octave}
              </sub>
            </>
          ) : (
            <span className="text-muted-ink/40">—</span>
          )}
        </div>
        <p className="mt-2 font-serif text-xs text-muted-ink">
          The steadiest note you've been holding. Vibrato won't shake it.
        </p>
      </div>
    </section>
  );
}

/* ------------------------------ Chord Panel ----------------------------- */

const CHORD_CONFIDENCE_THRESHOLD = 0.55;

function ChordPanel({ chord }: { chord: { label: string; confidence: number } | null }) {
  const conf = chord?.confidence ?? 0;
  const confident = !!chord && conf >= CHORD_CONFIDENCE_THRESHOLD;

  return (
    <section className="space-y-5" aria-labelledby="chord-heading">
      <div className="flex items-center justify-center gap-2">
        <h2
          id="chord-heading"
          className="font-display text-xl uppercase tracking-widest text-muted-ink"
        >
          Chord
        </h2>
        <span className="rounded-sm border border-accent-amber/60 bg-accent-amber/10 px-2 py-0.5 font-vintage text-[0.6rem] uppercase tracking-widest text-accent-amber">
          Experimental
        </span>
      </div>

      <p className="mx-auto max-w-md text-center font-serif text-sm text-muted-ink">
        Works best on open, ringing chords — one strum at a time. Major, minor, and 7th only.
      </p>

      <div role="status" aria-live="polite" aria-atomic="true" className="text-center">
        <div
          className="font-display leading-none text-[6rem] sm:text-[9rem]"
          style={{ color: confident ? "var(--accent-amber)" : "oklch(0.6 0.03 60 / 0.4)" }}
        >
          {confident ? chord!.label : "—"}
        </div>
        <div className="mt-2 font-vintage text-sm uppercase tracking-[0.3em] text-muted-ink">
          {confident ? "Sounds right" : chord ? "Listening…" : "Strum a chord"}
        </div>
      </div>

      <div className="mx-auto h-2 max-w-xs overflow-hidden rounded-full border border-muted-ink/40 bg-card">
        <div
          className="h-full bg-accent-amber transition-all duration-200"
          style={{ width: `${Math.round(conf * 100)}%` }}
          aria-label={`Confidence ${Math.round(conf * 100)} percent`}
        />
      </div>
    </section>
  );
}

/* -------------------------------- Footer ------------------------------- */

function Footer() {
  return (
    <footer className="mt-8 border-t border-muted-ink/30 pt-4 text-center">
      <div className="font-vintage text-[0.65rem] uppercase tracking-[0.35em] text-muted-ink/80">
        By Johnny Devils
      </div>
    </footer>
  );
}
