import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AudioEngine,
  autoCorrelate,
  bestChord,
  computeChroma,
  freqToNote,
  noteToFreq,
  NOTE_NAMES,
} from "../lib/audio-engine";

export const Route = createFileRoute("/")({
  component: JohnnyDevilsTuner,
  head: () => ({
    meta: [
      { title: "Johnny Devils — Tuner, Note & Chord" },
      {
        name: "description",
        content:
          "Tune your guitar, name any note, guess the chord. A vintage browser audio tool from Johnny Devils.",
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

function JohnnyDevilsTuner() {
  const [mode, setMode] = useState<Mode>("tuner");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const engineRef = useRef<AudioEngine | null>(null);
  const rafRef = useRef<number | null>(null);

  const [pitch, setPitch] = useState<number>(-1);
  const smoothedPitchRef = useRef<number>(-1);
  const [presetId, setPresetId] = useState<string>("standard");
  const preset = useMemo(() => PRESETS.find((p) => p.id === presetId)!, [presetId]);

  // Note-mode: hold strongest recent note
  const holdRef = useRef<{ midi: number; count: number; freq: number }>({ midi: -1, count: 0, freq: -1 });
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
    setPitch(-1);
    smoothedPitchRef.current = -1;
    setHeldNote(null);
    setChord(null);
    chromaSmoothedRef.current = new Array(12).fill(0);
  }, []);

  // Main animation loop
  useEffect(() => {
    if (!running) return;
    const loop = () => {
      const engine = engineRef.current;
      if (!engine) return;

      if (mode === "tuner" || mode === "note") {
        const buf = engine.getTimeDomain();
        if (buf) {
          const f = autoCorrelate(buf, engine.sampleRate);
          if (f > 0) {
            const smoothing = mode === "note" ? 0.85 : 0.55;
            if (smoothedPitchRef.current > 0) {
              smoothedPitchRef.current =
                smoothedPitchRef.current * smoothing + f * (1 - smoothing);
            } else {
              smoothedPitchRef.current = f;
            }
            setPitch(smoothedPitchRef.current);

            if (mode === "note") {
              const { midi } = freqToNote(smoothedPitchRef.current);
              const hold = holdRef.current;
              if (midi === hold.midi) {
                hold.count += 1;
                hold.freq = smoothedPitchRef.current;
              } else {
                hold.midi = midi;
                hold.count = 1;
                hold.freq = smoothedPitchRef.current;
              }
              if (hold.count >= 6) {
                setHeldNote({ midi: hold.midi, freq: hold.freq });
              }
            }
          } else {
            // fade out
            if (smoothedPitchRef.current > 0) {
              setPitch(-1);
              smoothedPitchRef.current = -1;
            }
          }
        }
      } else if (mode === "chord") {
        const spec = engine.getFrequencyData();
        const timeBuf = engine.getTimeDomain();
        // volume gate
        let rms = 0;
        if (timeBuf) {
          for (let i = 0; i < timeBuf.length; i++) rms += timeBuf[i] * timeBuf[i];
          rms = Math.sqrt(rms / timeBuf.length);
        }
        if (spec && rms > 0.015) {
          const chroma = computeChroma(spec, engine.sampleRate, engine.fftSize);
          const s = chromaSmoothedRef.current;
          for (let i = 0; i < 12; i++) s[i] = s[i] * 0.7 + chroma[i] * 0.3;
          const guess = bestChord(s);
          if (guess) setChord(guess);
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [running, mode]);

  useEffect(() => () => engineRef.current?.stop(), []);

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
        <Header />

        <Tabs mode={mode} onChange={setMode} />

        <main className="mt-6">
          {error && (
            <div
              role="alert"
              className="mb-6 rounded-md border border-oxblood/40 bg-oxblood/10 p-4 text-sm text-oxblood"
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

              <div className="mt-8 flex justify-center">
                <button
                  onClick={stop}
                  className="rounded-sm border border-tobacco/50 bg-transparent px-4 py-2 font-vintage text-sm text-tobacco transition-colors hover:bg-tobacco/10"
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
      <div className="font-vintage text-[0.7rem] uppercase tracking-[0.4em] text-tobacco">
        Est. by
      </div>
      <h1 className="mt-1 font-display text-4xl leading-none text-oxblood sm:text-6xl">
        Johnny&nbsp;Devils
      </h1>
      <div className="mx-auto mt-3 h-px w-40 bg-tobacco/50" />
      <p className="mt-3 font-vintage text-xs uppercase tracking-[0.3em] text-tobacco">
        Tuner &middot; Note &middot; Chord
      </p>
    </header>
  );
}

function Tabs({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const tabs: { id: Mode; label: string; hint?: string }[] = [
    { id: "tuner", label: "Tuner" },
    { id: "note", label: "Note / Voice" },
    { id: "chord", label: "Chord", hint: "exp." },
  ];
  return (
    <nav
      className="mt-8 flex items-stretch justify-center gap-0 border-y-2 border-double border-tobacco/60"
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
              "relative flex-1 px-3 py-3 font-display text-sm uppercase tracking-widest transition-colors sm:text-base",
              "focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-oxblood",
              active ? "bg-oxblood text-primary-foreground" : "text-tobacco hover:bg-tobacco/10",
              i > 0 ? "border-l border-tobacco/40" : "",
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
    <div className="rounded-md border border-tobacco/40 bg-card/60 p-8 text-center shadow-[inset_0_0_60px_oklch(0.35_0.05_55_/_0.08)]">
      <h2 className="font-display text-3xl text-ink">Strike a chord, pardner.</h2>
      <p className="mx-auto mt-3 max-w-md font-serif text-sm text-tobacco">
        Everything runs in your browser. No recording, no uploads. Grant mic access and pluck a
        string.
      </p>
      <button
        onClick={onStart}
        className="mt-6 inline-flex items-center justify-center rounded-sm border-2 border-oxblood bg-oxblood px-6 py-3 font-display text-lg uppercase tracking-widest text-primary-foreground transition-transform hover:scale-[1.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-hot"
      >
        Turn on the mic
      </button>
    </div>
  );
}

/* ------------------------------ Tuner Panel ------------------------------ */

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

  let targetMidi: number | null = null;
  if (detected) {
    if (preset.id === "chroma") {
      targetMidi = detected.midi;
    } else {
      // Closest string
      let best = preset.strings[0];
      let dist = Infinity;
      for (const s of preset.strings) {
        const d = Math.abs(detected.midi + detected.cents / 100 - s.midi);
        if (d < dist) { dist = d; best = s; }
      }
      targetMidi = best.midi;
    }
  }

  let cents = 0;
  let displayName = "—";
  let displayOctave: number | string = "";
  if (detected && targetMidi != null) {
    const targetFreq = noteToFreq(targetMidi);
    cents = Math.round(1200 * Math.log2(pitch / targetFreq));
    cents = Math.max(-50, Math.min(50, cents));
    const targetName = NOTE_NAMES[(targetMidi + 1200) % 12];
    const octave = Math.floor(targetMidi / 12) - 1;
    displayName = targetName;
    displayOctave = octave;
  } else if (detected) {
    displayName = detected.name;
    displayOctave = detected.octave;
  }

  const inTune = detected && Math.abs(cents) <= 5;
  const color = inTune
    ? "var(--amber-hot)"
    : Math.abs(cents) > 20
    ? "var(--oxblood)"
    : "var(--denim)";

  return (
    <section aria-labelledby="tuner-heading" className="space-y-6">
      <h2 id="tuner-heading" className="sr-only">Tuner</h2>

      <PresetSelector value={preset.id} onChange={onPresetChange} />

      <VuMeter cents={detected ? cents : null} inTune={!!inTune} />

      <div className="text-center">
        <div
          className={[
            "font-display leading-none transition-colors",
            "text-[7rem] sm:text-[10rem]",
            detected ? "" : "text-tobacco/40",
          ].join(" ")}
          style={{ color: detected ? color : undefined }}
        >
          {displayName}
          {detected && (
            <sub className="ml-1 font-vintage text-2xl tracking-normal align-baseline">
              {displayOctave}
            </sub>
          )}
        </div>
        <div className="mt-2 font-vintage text-sm uppercase tracking-[0.3em] text-tobacco">
          {detected
            ? inTune
              ? "In tune"
              : `${cents > 0 ? "+" : ""}${cents} cents ${cents > 0 ? "sharp" : "flat"}`
            : "Play a string"}
        </div>
        {detected && (
          <div className="mt-1 font-vintage text-xs text-tobacco/70">
            {pitch.toFixed(1)} Hz
          </div>
        )}
      </div>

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
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oxblood",
              active
                ? "border-oxblood bg-oxblood text-primary-foreground"
                : "border-tobacco/50 text-tobacco hover:bg-tobacco/10",
            ].join(" ")}
          >
            {p.name}
          </button>
        );
      })}
    </div>
  );
}

function StringDots({
  preset,
  detectedMidi,
}: {
  preset: Preset;
  detectedMidi: number | null;
}) {
  return (
    <div className="flex justify-center gap-3">
      {preset.strings.map((s, i) => {
        const on = detectedMidi === s.midi;
        return (
          <div
            key={i}
            className={[
              "flex h-9 w-9 items-center justify-center rounded-full border-2 font-display text-sm transition-colors",
              on ? "border-amber-hot bg-amber-hot text-ink" : "border-tobacco/40 text-tobacco",
            ].join(" ")}
          >
            {s.label}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------------------- VU-style meter ----------------------------- */

function VuMeter({ cents, inTune }: { cents: number | null; inTune: boolean }) {
  // Needle angle: -50 cents => -45deg, +50 cents => +45deg
  const angle = cents == null ? 0 : (cents / 50) * 45;
  const glow = inTune ? "glow-amber" : "";
  return (
    <div className="mx-auto w-full max-w-lg">
      <div
        className="relative aspect-[2/1] overflow-hidden rounded-t-full border-2 border-tobacco/60 bg-[radial-gradient(ellipse_at_center_bottom,_oklch(0.88_0.03_85)_0%,_oklch(0.78_0.04_75)_60%,_oklch(0.62_0.05_60)_100%)] shadow-[inset_0_-10px_20px_oklch(0.3_0.04_50/0.35)]"
      >
        {/* tick marks */}
        <svg viewBox="0 0 200 100" className="absolute inset-0 h-full w-full">
          {Array.from({ length: 11 }).map((_, i) => {
            const t = (i - 5) / 5; // -1..1
            const a = (t * 45 * Math.PI) / 180;
            const r1 = 78;
            const r2 = i === 5 ? 62 : i % 5 === 0 ? 66 : 70;
            const cx = 100 + Math.sin(a) * r1;
            const cy = 95 - Math.cos(a) * r1;
            const cx2 = 100 + Math.sin(a) * r2;
            const cy2 = 95 - Math.cos(a) * r2;
            return (
              <line
                key={i}
                x1={cx}
                y1={cy}
                x2={cx2}
                y2={cy2}
                stroke={i === 5 ? "var(--oxblood)" : "var(--ink)"}
                strokeWidth={i === 5 ? 1.6 : 0.8}
                opacity={0.85}
              />
            );
          })}
          {/* labels */}
          <text x="18" y="92" fontSize="7" fill="var(--tobacco)" fontFamily="Special Elite">
            ♭ flat
          </text>
          <text x="150" y="92" fontSize="7" fill="var(--tobacco)" fontFamily="Special Elite">
            sharp ♯
          </text>
          <text
            x="100"
            y="30"
            fontSize="8"
            textAnchor="middle"
            fill="var(--oxblood)"
            fontFamily="Rye"
            letterSpacing="1"
          >
            IN TUNE
          </text>
        </svg>

        {/* Needle */}
        <div
          className={`absolute bottom-[5%] left-1/2 h-[85%] w-[3px] origin-bottom rounded-full bg-ink transition-transform duration-150 ease-out ${glow}`}
          style={{
            transform: `translateX(-50%) rotate(${angle}deg)`,
            backgroundColor: inTune ? "var(--amber-hot)" : "var(--ink)",
          }}
        />
        {/* Pivot */}
        <div className="absolute bottom-[3%] left-1/2 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-ink bg-tobacco shadow-[0_0_0_3px_oklch(0.35_0.05_55/0.4)]" />
      </div>
    </div>
  );
}

/* ------------------------------ Note Panel ------------------------------ */

function NotePanel({ pitch, held }: { pitch: number; held: { midi: number; freq: number } | null }) {
  const live = pitch > 0 ? freqToNote(pitch) : null;
  const holdNote = held ? {
    name: NOTE_NAMES[(held.midi + 1200) % 12],
    octave: Math.floor(held.midi / 12) - 1,
    freq: held.freq,
  } : null;

  return (
    <section className="space-y-8 text-center" aria-labelledby="note-heading">
      <h2 id="note-heading" className="sr-only">Note identifier</h2>

      <div>
        <div className="font-vintage text-xs uppercase tracking-[0.3em] text-tobacco">
          Live pitch
        </div>
        <div
          className="mt-2 font-display text-[8rem] leading-none text-denim sm:text-[12rem]"
          style={{ color: live ? undefined : "oklch(0.6 0.03 60 / 0.4)" }}
        >
          {live ? live.name : "—"}
          {live && (
            <sub className="ml-1 font-vintage text-3xl align-baseline text-tobacco">
              {live.octave}
            </sub>
          )}
        </div>
        <div className="font-vintage text-sm text-tobacco">
          {live ? `${pitch.toFixed(1)} Hz` : "Sing or play a single note"}
        </div>
      </div>

      <div className="mx-auto max-w-md rounded-md border border-tobacco/40 bg-card/70 p-5">
        <div className="font-vintage text-xs uppercase tracking-[0.3em] text-tobacco">
          Held note
        </div>
        <div className="mt-1 font-display text-5xl text-oxblood">
          {holdNote ? (
            <>
              {holdNote.name}
              <sub className="ml-1 font-vintage text-xl align-baseline text-tobacco">
                {holdNote.octave}
              </sub>
            </>
          ) : (
            <span className="text-tobacco/40">—</span>
          )}
        </div>
        <p className="mt-2 font-serif text-xs text-tobacco">
          The steadiest note you've been holding. Vibrato won't shake it.
        </p>
      </div>
    </section>
  );
}

/* ------------------------------ Chord Panel ----------------------------- */

function ChordPanel({ chord }: { chord: { label: string; confidence: number } | null }) {
  const conf = chord?.confidence ?? 0;
  const confLabel =
    conf > 0.7 ? "Sounds right" : conf > 0.45 ? "Best guess" : "Hard to tell";

  return (
    <section className="space-y-6" aria-labelledby="chord-heading">
      <div className="flex items-center justify-center gap-2">
        <h2 id="chord-heading" className="font-display text-xl uppercase tracking-widest text-tobacco">
          Chord
        </h2>
        <span className="rounded-sm border border-oxblood/60 bg-oxblood/10 px-2 py-0.5 font-vintage text-[0.6rem] uppercase tracking-widest text-oxblood">
          Experimental
        </span>
      </div>

      <p className="mx-auto max-w-md text-center font-serif text-sm text-tobacco">
        Strum an open chord and hold it. This one's a bit rough — best on ringing majors and
        minors. Muted or heavily distorted chords will fool it.
      </p>

      <div className="text-center">
        <div
          className="font-display leading-none text-[7rem] sm:text-[10rem]"
          style={{ color: chord ? "var(--oxblood)" : "oklch(0.6 0.03 60 / 0.4)" }}
        >
          {chord?.label ?? "—"}
        </div>
        <div className="mt-2 font-vintage text-sm uppercase tracking-[0.3em] text-tobacco">
          {chord ? confLabel : "Strum a chord"}
        </div>
      </div>

      <div className="mx-auto h-2 max-w-xs overflow-hidden rounded-full border border-tobacco/40 bg-card">
        <div
          className="h-full bg-oxblood transition-all duration-200"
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
    <footer className="mt-16 border-t border-tobacco/30 pt-4 text-center">
      <div className="font-vintage text-[0.65rem] uppercase tracking-[0.35em] text-tobacco/80">
        A Johnny Devils production &nbsp;·&nbsp; Runs in your browser &nbsp;·&nbsp; No signal, no
        service
      </div>
    </footer>
  );
}
