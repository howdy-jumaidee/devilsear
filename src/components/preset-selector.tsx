import { PRESETS } from "../lib/presets";

export function PresetSelector({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {PRESETS.map((p) => {
        const active = p.id === value;
        return (
          <button
            key={p.id}
            onClick={() => onChange(p.id)}
            className={[
              "rounded-sm border px-3 py-1.5 font-sans text-xs uppercase tracking-widest transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red",
              active
                ? "border-red bg-red text-white"
                : "border-quiet/50 text-quiet hover:bg-quiet/10",
            ].join(" ")}
          >
            {p.name}
          </button>
        );
      })}
    </div>
  );
}
