import { PRESETS } from "../lib/presets";

type TopBarProps = { value: string; onChange: (id: string) => void } | { label: string };

/**
 * The top row, like .top in the drawing. Tuner mode gets the tuning picker: a
 * black circle, the preset name and a chevron, with a real native <select>
 * lying over the pill with opacity 0, so keyboard, touch and screen readers
 * all work. Note and chord mode get a fixed label with no picker.
 */
export function TopBar(props: TopBarProps) {
  return (
    <div className="flex items-center justify-between text-[14px]">
      {"label" in props ? (
        <div className="flex items-center gap-[9px] py-[4px]">
          <span
            aria-hidden="true"
            className="grid h-[26px] w-[26px] place-items-center rounded-full bg-ink text-[11px] leading-none font-medium text-white"
          >
            D
          </span>
          <span className="font-normal">{props.label}</span>
        </div>
      ) : (
        <Picker value={props.value} onChange={props.onChange} />
      )}
      <span className="hidden text-[12px] text-quiet @min-[760px]:block">Stays on your device</span>
    </div>
  );
}

function Picker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const preset = PRESETS.find((p) => p.id === value) ?? PRESETS[0];

  return (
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
  );
}
