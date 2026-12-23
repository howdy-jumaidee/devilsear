import type { Mode } from "../lib/presets";

export function ModeTabs({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const tabs: { id: Mode; label: string; hint?: string }[] = [
    { id: "tuner", label: "Tuner" },
    { id: "note", label: "Note" },
    { id: "chord", label: "Chord", hint: "exp." },
  ];
  return (
    <nav
      className="mt-5 flex items-stretch justify-center gap-0 border-y-2 border-double border-quiet/60"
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
              "relative flex-1 px-3 py-2.5 font-sans text-sm uppercase tracking-widest transition-colors sm:text-base",
              "focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-red",
              active ? "bg-red text-white" : "text-quiet hover:bg-quiet/10",
              i > 0 ? "border-l border-quiet/40" : "",
            ].join(" ")}
          >
            {t.label}
            {t.hint && (
              <span className="ml-2 rounded-sm border border-current/60 px-1 font-sans text-[0.55rem] uppercase tracking-widest align-middle">
                {t.hint}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
