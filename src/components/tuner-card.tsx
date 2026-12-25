import { useEffect, useRef, useState } from "react";
import type { TunerFine, TunerReading } from "../hooks/use-tuner-reading";
import { NOTE_NAMES } from "../lib/audio-engine";
import { noteWords } from "../lib/note-words";
import type { Preset } from "../lib/presets";
import { playReferenceTone } from "../lib/reference-tone";
import { StrobeMeter } from "./strobe-meter";

const STROBE_STORAGE_KEY = "devilsear.strobe";

/**
 * The frosted meter card, like .meter in the drawing: cents and Hz, the rail
 * with its centre tick and dot (or the optional strobe view), then the string
 * keys of the preset. The locked target string is filled, green when in tune.
 * Chromatic has no keys. A key plays its reference tone at the chosen concert
 * pitch (a4).
 *
 * Fine meter updates (dot position, cents text, Hz text) write straight to
 * the DOM via refs on each pitch frame, avoiding React re-renders.
 */
export function TunerCard({
  reading,
  preset,
  a4,
}: {
  reading: TunerReading;
  preset: Preset;
  a4: number;
}) {
  const { state, targetMidi, fine } = reading;
  const idle = state === "idle";
  const inTune = state === "in";

  const [strobe, setStrobe] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const showStrobe = strobe && !reducedMotion;

  const centsRef = useRef<HTMLElement>(null);
  const hzRef = useRef<HTMLSpanElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (window.localStorage.getItem(STROBE_STORAGE_KEY) === "1") {
        setStrobe(true);
      }
    } catch {
      // Ignore storage errors (e.g. private browsing or restricted storage).
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const toggleStrobe = () => {
    const next = !strobe;
    setStrobe(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STROBE_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors.
      }
    }
  };

  useEffect(() => {
    const apply = ({ cents, hz }: TunerFine) => {
      if (centsRef.current) {
        if (cents == null) {
          centsRef.current.textContent = "";
        } else {
          // Real minus sign (U+2212), plus, or nothing at zero.
          const sign = cents === 0 ? "" : cents > 0 ? "+" : "\u2212";
          centsRef.current.textContent = `${sign}${Math.abs(cents)} cents`;
        }
      }
      if (hzRef.current) {
        hzRef.current.textContent = cents == null || hz == null ? "\u00a0" : `${hz.toFixed(1)} Hz`;
      }
      if (dotRef.current) {
        dotRef.current.style.left = `${50 + (cents ?? 0) * 0.9}%`;
      }
    };

    apply(fine.get());
    return fine.subscribe(apply);
  }, [fine, showStrobe]);

  return (
    <div className="card-glass w-full px-[22px] pt-[22px] pb-[18px]">
      <div className="flex min-h-[1.65em] items-center justify-between font-mono text-[13px] font-normal text-quiet">
        <b
          ref={centsRef}
          className={inTune ? "font-medium text-tune-text" : "font-medium text-ink"}
        />
        <div className="flex items-center gap-[10px]">
          <span ref={hzRef} />
          <button
            type="button"
            aria-pressed={strobe}
            title={reducedMotion ? "Strobe is off when reduced motion is on" : undefined}
            onClick={toggleStrobe}
            className={[
              "inline-flex h-[24px] cursor-pointer items-center rounded-full px-[10px] font-mono text-[12px] leading-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
              strobe ? "bg-ink text-on-ink" : "bg-ink/6 text-quiet",
            ].join(" ")}
          >
            Strobe
          </button>
        </div>
      </div>

      {showStrobe ? (
        <div className="mt-[8px] mb-[6px]">
          <StrobeMeter fine={fine} inTune={inTune} idle={idle} />
        </div>
      ) : (
        <div className="relative mt-[8px] mb-[6px] h-[44px]">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-[21px] h-[2px] rounded-[2px] bg-ink/14"
          />
          <div
            aria-hidden="true"
            className="absolute top-[9px] left-1/2 -ml-px h-[26px] w-[2px] rounded-[2px] bg-ink/50"
          />
          <div
            ref={dotRef}
            aria-hidden="true"
            className={[
              "meter-dot absolute top-[8px] left-1/2 z-[1] -ml-[14px] h-[28px] w-[28px] rounded-full",
              inTune ? "bg-tune shadow-dot-on" : "bg-ink shadow-dot",
              idle ? "opacity-0" : "opacity-100",
            ].join(" ")}
          />
        </div>
      )}

      {preset.strings.length > 0 && (
        <div className="flex justify-between border-t border-hair pt-[14px]">
          {preset.strings.map((s, i) => {
            const hit = !idle && targetMidi === s.midi;
            const octave = Math.floor(s.midi / 12) - 1;
            // The spoken name follows the preset: a flats tuning (Half step
            // down) says "E flat", the others say the engine's sharp name.
            const words = noteWords(NOTE_NAMES[((s.midi % 12) + 12) % 12], preset.flats);
            return (
              <button
                key={i}
                type="button"
                aria-label={`Play ${words ? words.spoken : s.label} ${octave}`}
                onClick={() => playReferenceTone(s.midi, a4)}
                className={[
                  "h-[32px] w-[32px] cursor-pointer rounded-full text-center text-[14px] leading-[32px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                  hit
                    ? inTune
                      ? "bg-tune font-medium text-on-tune shadow-key"
                      : "bg-surface font-medium text-ink shadow-key"
                    : "text-quiet hover:bg-surface-hover",
                ].join(" ")}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
