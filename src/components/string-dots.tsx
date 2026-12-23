import type { Preset } from "../lib/presets";

export function StringDots({
  preset,
  detectedMidi,
}: {
  preset: Preset;
  detectedMidi: number | null;
}) {
  return (
    <div className="flex justify-center gap-2">
      {preset.strings.map((s, i) => {
        const on = detectedMidi === s.midi;
        return (
          <div
            key={i}
            className={[
              "flex h-8 w-8 items-center justify-center rounded-full border-2 font-sans text-sm transition-colors",
              on ? "border-red bg-red text-ink" : "border-quiet/40 text-quiet",
            ].join(" ")}
          >
            {s.label}
          </div>
        );
      })}
    </div>
  );
}
