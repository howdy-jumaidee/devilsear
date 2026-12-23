import { useEffect, useId, useRef, useState } from "react";
import { PRESETS } from "../lib/presets";

type TopBarProps = { value: string; onChange: (id: string) => void } | { label: string };

/**
 * The top row, like .top in the drawing. Tuner mode gets the tuning picker: a
 * black circle, the preset name and a chevron button that opens a frosted
 * listbox menu below the pill. Note and chord mode get a fixed label with no
 * picker.
 */
export function TopBar(props: TopBarProps) {
  return (
    <div className="flex items-center text-[14px]">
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
    </div>
  );
}

function Picker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const baseId = useId();
  const listboxId = `${baseId}-listbox`;
  const optionId = (presetId: string) => `${baseId}-option-${presetId}`;

  const selectedIndex = Math.max(
    0,
    PRESETS.findIndex((p) => p.id === value),
  );
  const preset = PRESETS[selectedIndex];

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(selectedIndex);
  const [highlightIndex, setHighlightIndex] = useState<number | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (open) {
      listboxRef.current?.focus({ preventScroll: true });
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(e: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setHighlightIndex(null);
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  function openMenu(fromKeyboard: boolean) {
    setActiveIndex(selectedIndex);
    setHighlightIndex(fromKeyboard ? selectedIndex : null);
    setOpen(true);
  }

  function closeMenu(returnFocus: boolean) {
    setOpen(false);
    setHighlightIndex(null);
    if (returnFocus) {
      buttonRef.current?.focus();
    }
  }

  function pickOption(index: number, returnFocus: boolean) {
    const picked = PRESETS[index];
    if (picked) {
      onChange(picked.id);
    }
    closeMenu(returnFocus);
  }

  function handleButtonKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      openMenu(true);
    }
  }

  function handleListboxKeyDown(e: React.KeyboardEvent<HTMLUListElement>) {
    switch (e.key) {
      case "ArrowDown": {
        e.preventDefault();
        const next = Math.min(activeIndex + 1, PRESETS.length - 1);
        setActiveIndex(next);
        setHighlightIndex(next);
        break;
      }
      case "ArrowUp": {
        e.preventDefault();
        const next = Math.max(activeIndex - 1, 0);
        setActiveIndex(next);
        setHighlightIndex(next);
        break;
      }
      case "Home": {
        e.preventDefault();
        setActiveIndex(0);
        setHighlightIndex(0);
        break;
      }
      case "End": {
        e.preventDefault();
        const last = PRESETS.length - 1;
        setActiveIndex(last);
        setHighlightIndex(last);
        break;
      }
      case "Enter":
      case " ": {
        e.preventDefault();
        pickOption(activeIndex, true);
        break;
      }
      case "Escape": {
        e.preventDefault();
        closeMenu(true);
        break;
      }
      case "Tab": {
        buttonRef.current?.focus();
        setOpen(false);
        setHighlightIndex(null);
        break;
      }
    }
  }

  const activePreset = PRESETS[activeIndex] ?? preset;

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={`Tuning: ${preset.name}`}
        onClick={() => {
          if (open) {
            closeMenu(false);
          } else {
            openMenu(false);
          }
        }}
        onKeyDown={handleButtonKeyDown}
        className="flex cursor-pointer items-center gap-[9px] rounded-full py-[4px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
      >
        <span
          aria-hidden="true"
          className="grid h-[26px] w-[26px] place-items-center rounded-full bg-ink text-[11px] leading-none font-medium text-white"
        >
          D
        </span>
        <span className="font-normal">{preset.name}</span>
        <span
          aria-hidden="true"
          className={[
            "h-[6px] w-[6px] border-t-[1.4px] border-r-[1.4px] border-quiet transition-transform duration-[120ms] ease-[var(--ease-out)] motion-reduce:transition-none",
            open ? "rotate-[135deg]" : "rotate-45",
          ].join(" ")}
        />
      </button>

      {open && (
        <ul
          ref={listboxRef}
          id={listboxId}
          role="listbox"
          tabIndex={-1}
          aria-label="Tuning"
          aria-activedescendant={optionId(activePreset.id)}
          onKeyDown={handleListboxKeyDown}
          onMouseLeave={() => setHighlightIndex(null)}
          className="card-glass absolute top-full left-0 z-50 mt-[8px] min-w-[200px] rounded-[18px] p-[6px] outline-none transition-opacity duration-[120ms] ease-[var(--ease-out)] starting:opacity-0 motion-reduce:transition-none"
        >
          {PRESETS.map((p, index) => {
            const isSelected = p.id === preset.id;
            const isHighlighted = highlightIndex === index;
            return (
              <li
                key={p.id}
                id={optionId(p.id)}
                role="option"
                aria-selected={isSelected}
                onMouseMove={() => {
                  setActiveIndex(index);
                  setHighlightIndex(index);
                }}
                onClick={() => pickOption(index, false)}
                className={[
                  "flex h-[40px] cursor-pointer items-center justify-between gap-[12px] rounded-[12px] px-[12px] text-[14px] whitespace-nowrap text-ink select-none",
                  isHighlighted ? "bg-white/70" : "",
                ].join(" ")}
              >
                <span>{p.name}</span>
                {isSelected && (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 14 14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="flex-none"
                  >
                    <path d="M2.5 7.5 5.5 10.5 11.5 3.5" />
                  </svg>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
