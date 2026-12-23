import type { TunerReading } from "../hooks/use-tuner-reading";
import type { Preset } from "../lib/presets";

/**
 * The frosted meter card, like .meter in the drawing: cents and Hz, the rail
 * with its centre tick and dot, then the string keys of the preset. The
 * locked target string is filled, red when in tune. Chromatic has no keys.
 */
export function TunerCard({ reading, preset }: { reading: TunerReading; preset: Preset }) {
  const { state, cents, hz, targetMidi } = reading;
  const idle = state === "idle";
  const inTune = state === "in";
  const absCents = cents == null ? 0 : Math.abs(cents);
  // Real minus sign (U+2212), plus, or nothing at zero.
  const sign = cents == null || cents === 0 ? "" : cents > 0 ? "+" : "−";

  return (
    <div className="card-glass w-full px-[22px] pt-[22px] pb-[18px]">
      <div className="flex justify-between font-mono text-[13px] font-normal text-quiet">
        <b className={inTune ? "font-medium text-red-text" : "font-medium text-ink"}>
          {idle ? "" : `${sign}${absCents} cents`}
        </b>
        <span>{idle || hz == null ? " " : `${hz.toFixed(1)} Hz`}</span>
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
          aria-hidden="true"
          className={[
            "absolute top-[8px] z-[1] -ml-[14px] h-[28px] w-[28px] rounded-full",
            inTune ? "bg-red shadow-dot-on" : "bg-ink shadow-dot",
            idle ? "opacity-0" : "opacity-100",
          ].join(" ")}
          style={{
            left: `${50 + (cents ?? 0) * 0.9}%`,
            transition:
              "left 160ms var(--ease-out), background-color 200ms var(--ease-out), opacity 200ms var(--ease-out)",
          }}
        />
      </div>

      {preset.strings.length > 0 && (
        <div className="flex justify-between border-t border-hair pt-[14px]">
          {preset.strings.map((s, i) => {
            const hit = !idle && targetMidi === s.midi;
            return (
              <span
                key={i}
                className={[
                  "h-[32px] w-[32px] rounded-full text-center text-[14px] leading-[32px]",
                  hit
                    ? inTune
                      ? "bg-red font-medium text-paper shadow-key"
                      : "bg-paper font-medium text-ink shadow-key"
                    : "text-quiet",
                ].join(" ")}
              >
                {s.label}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
