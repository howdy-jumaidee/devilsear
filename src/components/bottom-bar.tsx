import type { Mode } from "../lib/presets";

const MODES: { id: Mode; label: string }[] = [
  { id: "tuner", label: "Tuner" },
  { id: "note", label: "Note" },
  { id: "chord", label: "Chord" },
];

type BottomBarProps = {
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  running: boolean;
  onStart: () => void;
  onStop: () => void;
};

/**
 * The Tuner, Note, Chord pill switch and the round mic button, like .tabs and
 * .mic in the drawing, side by side in thumb reach.
 */
export function BottomBar({ mode, onModeChange, running, onStart, onStop }: BottomBarProps) {
  return (
    <div className="mt-[14px] flex justify-center gap-[10px] @min-[760px]:mt-[30px]">
      <div
        role="group"
        aria-label="Mode"
        className="card-glass flex max-w-[330px] flex-1 rounded-full p-[5px]"
      >
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={mode === m.id}
            onClick={() => onModeChange(m.id)}
            className={[
              "flex-1 rounded-full text-center text-[14px] leading-[40px]",
              mode === m.id ? "bg-white font-medium text-ink shadow-tab" : "text-quiet",
            ].join(" ")}
          >
            {m.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={running ? onStop : onStart}
        aria-label={running ? "Stop listening" : "Start listening"}
        className="grid h-[50px] w-[50px] flex-none place-items-center rounded-full border-0 bg-ink text-white"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 18 18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <rect x="6.2" y="1.5" width="5.6" height="9" rx="2.8" />
          <path d="M3.2 8.6a5.8 5.8 0 0 0 11.6 0M9 14.4v2.1" />
        </svg>
      </button>
    </div>
  );
}
