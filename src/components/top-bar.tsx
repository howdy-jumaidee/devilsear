import { useEffect, useId, useRef, useState } from "react";
import { A4_DEFAULT, A4_MAX, A4_MIN } from "../lib/concert-pitch";
import { PRESETS } from "../lib/presets";
import { ThemeToggle } from "./theme-toggle";

type TopBarProps =
  | { value: string; onChange: (id: string) => void; a4: number; onA4Change: (n: number) => void }
  | { label: string; a4: number };

/**
 * The top row, like .top in the drawing. Tuner mode gets the tuning picker: a
 * black circle, the preset name and a chevron button that opens a frosted
 * listbox menu below the pill, with the concert pitch (A4) under a hairline
 * at the bottom of the same panel. Note and chord mode get a fixed label with
 * no picker. When the concert pitch is not 440, every mode shows "A4 ... Hz"
 * in quiet text after the label, so nobody forgets it is on.
 */
export function TopBar(props: TopBarProps) {
  return (
    <div className="flex items-center gap-[10px] text-[14px]">
      {"label" in props ? (
        <div className="flex items-center gap-[9px] py-[4px]">
          <span
            aria-hidden="true"
            className="grid h-[26px] w-[26px] place-items-center rounded-full bg-ink text-[11px] leading-none font-medium text-on-ink"
          >
            D
          </span>
          <span className="font-normal">{props.label}</span>
        </div>
      ) : (
        <Picker
          value={props.value}
          onChange={props.onChange}
          a4={props.a4}
          onA4Change={props.onA4Change}
        />
      )}
      {props.a4 !== A4_DEFAULT && (
        <span className="font-mono text-[12px] text-quiet">A4 {props.a4} Hz</span>
      )}
      <div className="ml-auto">
        <ThemeToggle />
      </div>
    </div>
  );
}

function Picker({
  value,
  onChange,
  a4,
  onA4Change,
}: {
  value: string;
  onChange: (id: string) => void;
  a4: number;
  onA4Change: (n: number) => void;
}) {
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

  // Keep the active option visible while moving with the keyboard. The panel
  // scrolls, and block: "nearest" leaves the scroll position alone when the
  // option is already on screen, so mouse hover does not move anything.
  useEffect(() => {
    if (!open) return;
    listboxRef.current?.children[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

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
      // Tab is not handled here: the browser moves focus on to the A4
      // buttons under the list, and the menu stays open while focus is
      // inside the picker. Escape is handled on the container, so it works
      // from the A4 row too.
    }
  }

  const activePreset = PRESETS[activeIndex] ?? preset;

  const roundButtonClass = [
    "grid h-[40px] w-[40px] cursor-pointer place-items-center rounded-full text-[18px] leading-none text-ink",
    "hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
    "aria-disabled:cursor-default aria-disabled:opacity-30",
  ].join(" ");

  return (
    <div
      ref={containerRef}
      className="relative inline-flex"
      onKeyDown={(e) => {
        // Escape closes the menu from anywhere inside the picker, including
        // the A4 row, and returns focus to the pill.
        if (e.key === "Escape" && open) {
          e.preventDefault();
          closeMenu(true);
        }
      }}
      onBlur={(e) => {
        // The menu closes when focus leaves the picker. A null relatedTarget
        // means focus went nowhere, typically a mouse press on a row that is
        // not focusable; clicks outside are already handled above, and the
        // click on an option still needs to land, so only a focus move to
        // another element outside closes the menu here.
        const next = e.relatedTarget as Node | null;
        if (open && next && !e.currentTarget.contains(next)) {
          setOpen(false);
          setHighlightIndex(null);
        }
      }}
    >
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
          className="grid h-[26px] w-[26px] place-items-center rounded-full bg-ink text-[11px] leading-none font-medium text-on-ink"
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
        <div className="card-glass absolute top-full left-0 z-50 mt-[8px] max-h-[calc(100dvh-90px)] min-w-[200px] overflow-y-auto rounded-[18px] p-[6px] transition-opacity duration-[120ms] ease-[var(--ease-out)] starting:opacity-0 motion-reduce:transition-none">
          <ul
            ref={listboxRef}
            id={listboxId}
            role="listbox"
            tabIndex={-1}
            aria-label="Tuning"
            aria-activedescendant={optionId(activePreset.id)}
            onKeyDown={handleListboxKeyDown}
            onMouseLeave={() => setHighlightIndex(null)}
            className="outline-none"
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
                    isHighlighted ? "bg-surface-active" : "",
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

          {/* Concert pitch. One tap is 1 Hz. The buttons sit inside the
              picker, so tapping them keeps the menu open. The value is an
              output element, so a screen reader reads out each change.
              aria-disabled and not disabled: a disabled button drops the
              keyboard focus, and Escape would stop working at 430 and 450.
              The value is clamped where it is stored. */}
          <div className="mt-[6px] flex min-h-[40px] items-center justify-between gap-[12px] border-t border-hair px-[6px] pt-[6px]">
            <span className="pl-[6px] text-[14px] text-ink">A4</span>
            <div className="flex items-center gap-[6px]">
              <button
                type="button"
                aria-label="Lower A4"
                aria-disabled={a4 <= A4_MIN}
                onClick={() => onA4Change(a4 - 1)}
                className={roundButtonClass}
              >
                −
              </button>
              <output className="min-w-[64px] text-center font-mono text-[14px] text-ink">
                {a4} Hz
              </output>
              <button
                type="button"
                aria-label="Raise A4"
                aria-disabled={a4 >= A4_MAX}
                onClick={() => onA4Change(a4 + 1)}
                className={roundButtonClass}
              >
                +
              </button>
              {a4 !== A4_DEFAULT && (
                <button
                  type="button"
                  onClick={() => {
                    onA4Change(A4_DEFAULT);
                    // This button is about to go away. Keep the focus in the menu.
                    listboxRef.current?.focus({ preventScroll: true });
                  }}
                  className="h-[40px] cursor-pointer rounded-full px-[10px] text-[12px] text-quiet hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
