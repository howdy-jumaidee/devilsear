import { PRESETS } from "../lib/presets";

/**
 * The tuning picker, like .pick in the drawing: a black circle, the preset
 * name and a chevron. A real native <select> lies over the pill with
 * opacity 0, so keyboard, touch and screen readers all work.
 */
export function TopBar({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const preset = PRESETS.find((p) => p.id === value) ?? PRESETS[0];

  return (
    <div className="flex items-center justify-between text-[14px]">
      <div className="relative inline-flex rounded-full has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-ink">
        <div aria-hidden="true" className="flex items-center gap-[9px] py-[4px]">
          <span className="grid h-[26px] w-[26px] place-items-center rounded-full bg-ink text-[11px] leading-none font-medium text-white">
            D
          </span>
          <span className="font-normal">{preset.name}</span>
          <span className="h-[6px] w-[6px] rotate-45 border-t-[1.4px] border-r-[1.4px] border-quiet" />
        </div>
        <select
          aria-label="Tuning"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        >
          {PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <span className="hidden text-[12px] text-quiet @min-[760px]:block">Stays on your device</span>
    </div>
  );
}
