import { useEffect, useRef } from "react";
import type { TunerFine, TunerReading } from "../hooks/use-tuner-reading";
import { NOTE_NAMES } from "../lib/audio-engine";
import type { Preset } from "../lib/presets";
import { playReferenceTone } from "../lib/reference-tone";

/**
 * The frosted meter card, like .meter in the drawing: cents and Hz, the rail
 * with its centre tick and dot, then the string keys of the preset. The
 * locked target string is filled, red when in tune. Chromatic has no keys.
 *
 * Fine meter updates (dot position, cents text, Hz text) write straight to
 * the DOM via refs on each pitch frame, avoiding React re-renders.
 */
export function TunerCard({ reading, preset }: { reading: TunerReading; preset: Preset }) {
  const { state, targetMidi, fine } = reading;
  const idle = state === "idle";
  const inTune = state === "in";

  const centsRef = useRef<HTMLElement>(null);
  const hzRef = useRef<HTMLSpanElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);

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
  }, [fine]);

  return (
    <div className="card-glass w-full px-[22px] pt-[22px] pb-[18px]">
      <div className="flex min-h-[1.65em] justify-between font-mono text-[13px] font-normal text-quiet">
        <b
          ref={centsRef}
          className={inTune ? "font-medium text-red-text" : "font-medium text-ink"}
        />
        <span ref={hzRef} />
      </div>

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
            inTune ? "bg-red shadow-dot-on" : "bg-ink shadow-dot",
            idle ? "opacity-0" : "opacity-100",
          ].join(" ")}
        />
      </div>

      {preset.strings.length > 0 && (
        <div className="flex justify-between border-t border-hair pt-[14px]">
          {preset.strings.map((s, i) => {
            const hit = !idle && targetMidi === s.midi;
            const octave = Math.floor(s.midi / 12) - 1;
            return (
              <button
                key={i}
                type="button"
                aria-label={`Play ${NOTE_NAMES[s.midi % 12]}${octave}`}
                onClick={() => playReferenceTone(s.midi)}
                className={[
                  "h-[32px] w-[32px] cursor-pointer rounded-full text-center text-[14px] leading-[32px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                  hit
                    ? inTune
                      ? "bg-red font-medium text-white shadow-key"
                      : "bg-white font-medium text-ink shadow-key"
                    : "text-quiet hover:bg-white/60",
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
