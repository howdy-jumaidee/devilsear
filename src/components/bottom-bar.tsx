import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Mode } from "../lib/presets";

const MODES: { id: Mode; label: string }[] = [
  { id: "tuner", label: "Tuner" },
  { id: "note", label: "Note" },
  { id: "chord", label: "Chord" },
];

const TRACK_PADDING_PX = 5;
const DRAG_THRESHOLD_PX = 6;

type BottomBarProps = {
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  running: boolean;
  onStart: () => void;
  onStop: () => void;
};

type GestureState = {
  pointerId: number | null;
  startX: number;
  isDragging: boolean;
  previewIndex: number | null;
};

type TrackMetrics = {
  innerWidth: number;
  segmentWidth: number;
};

function clampIndex(index: number) {
  return Math.max(0, Math.min(MODES.length - 1, index));
}

function measureTrack(track: HTMLDivElement): TrackMetrics | null {
  const innerWidth = Math.max(0, track.clientWidth - TRACK_PADDING_PX * 2);
  if (innerWidth <= 0) return null;
  return { innerWidth, segmentWidth: innerWidth / MODES.length };
}

function setThumbX(thumb: HTMLDivElement | null, xPx: number, instant: boolean) {
  if (!thumb) return;
  if (instant) {
    thumb.style.transition = "none";
    thumb.style.setProperty("--thumb-x", `${xPx}px`);
    // Flush layout so resize positioning settles without a slide transition.
    void thumb.offsetWidth;
    thumb.style.transition = "";
  } else {
    thumb.style.setProperty("--thumb-x", `${xPx}px`);
  }
}

/**
 * The Tuner, Note, Chord pill switch and the round mic button, like .tabs and
 * .mic in the drawing, side by side in thumb reach.
 */
export function BottomBar({ mode, onModeChange, running, onStart, onStop }: BottomBarProps) {
  const activeIndex = Math.max(
    0,
    MODES.findIndex((m) => m.id === mode),
  );

  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const activeIndexRef = useRef(activeIndex);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const metricsRef = useRef<TrackMetrics>({ innerWidth: 0, segmentWidth: 0 });
  const gestureRef = useRef<GestureState>({
    pointerId: null,
    startX: 0,
    isDragging: false,
    previewIndex: null,
  });
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);

  const [pressed, setPressed] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;

    const syncSize = () => {
      const next = measureTrack(track);
      if (!next || next.innerWidth === metricsRef.current.innerWidth) return;
      metricsRef.current = next;
      if (!gestureRef.current.isDragging) {
        setThumbX(thumbRef.current, activeIndexRef.current * next.segmentWidth, true);
      }
    };

    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(track);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
    if (gestureRef.current.isDragging) return;
    const { segmentWidth } = metricsRef.current;
    if (segmentWidth > 0) {
      setThumbX(thumbRef.current, activeIndex * segmentWidth, false);
    } else if (thumbRef.current) {
      thumbRef.current.style.removeProperty("--thumb-x");
    }
  }, [activeIndex]);

  useEffect(() => {
    return () => {
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
      }
    };
  }, []);

  function getMetrics(): TrackMetrics | null {
    if (metricsRef.current.segmentWidth > 0) return metricsRef.current;
    const track = trackRef.current;
    if (!track) return null;
    const measured = measureTrack(track);
    if (measured) {
      metricsRef.current = measured;
    }
    return measured;
  }

  function pointerToTrack(clientX: number): { clampedX: number; index: number } | null {
    const track = trackRef.current;
    const metrics = getMetrics();
    if (!track || !metrics) return null;
    const rect = track.getBoundingClientRect();
    const pointerInnerX = clientX - rect.left - TRACK_PADDING_PX;
    const maxThumbX = metrics.innerWidth - metrics.segmentWidth;
    const clampedX = Math.max(0, Math.min(maxThumbX, pointerInnerX - metrics.segmentWidth / 2));
    const index = clampIndex(Math.round(clampedX / metrics.segmentWidth));
    return { clampedX, index };
  }

  function scheduleClearClickSuppression() {
    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current);
    }
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
      suppressTimerRef.current = null;
    }, 50);
  }

  function releaseCapture(track: HTMLDivElement, pointerId: number) {
    if (
      typeof track.hasPointerCapture === "function" &&
      typeof track.releasePointerCapture === "function" &&
      track.hasPointerCapture(pointerId)
    ) {
      track.releasePointerCapture(pointerId);
    }
  }

  // A tap selects through the buttons' own click, which every browser
  // delivers. The pointer handlers only add the pressed look and the slide.
  // Capture starts once the pointer has moved past the drag threshold, and the
  // press always ends on a window level pointerup or pointercancel, so a lost
  // event can never leave the switch stuck and swallowing the next tap.
  function endPress() {
    const g = gestureRef.current;
    g.pointerId = null;
    g.isDragging = false;
    g.previewIndex = null;
    if (thumbRef.current) {
      delete thumbRef.current.dataset.dragging;
    }
    setPressed(false);
    setPreviewIndex(null);
  }

  function cancelGesture() {
    const wasDragging = gestureRef.current.isDragging;
    endPress();
    if (wasDragging) {
      const { segmentWidth } = metricsRef.current;
      if (segmentWidth > 0) {
        setThumbX(thumbRef.current, activeIndexRef.current * segmentWidth, false);
      }
      scheduleClearClickSuppression();
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;

    // A new press always wins over an old one that never got its release.
    if (gestureRef.current.pointerId !== null) {
      cancelGesture();
    }

    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = null;
    }
    suppressClickRef.current = false;

    const pointerId = e.pointerId;
    gestureRef.current = {
      pointerId,
      startX: e.clientX,
      isDragging: false,
      previewIndex: null,
    };
    setPressed(true);

    // Moves are read at window level, so a slide still counts once the finger
    // or pointer leaves the switch. The track's own handlers would miss those.
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      trackMove(ev.clientX);
    };

    const onEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onEnd, true);
      window.removeEventListener("pointercancel", onEnd, true);
      if (gestureRef.current.pointerId !== pointerId) return;
      if (ev.type === "pointerup" && gestureRef.current.isDragging) {
        finishDrag(ev.clientX);
      } else if (ev.type === "pointercancel") {
        cancelGesture();
      } else {
        endPress();
      }
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onEnd, true);
    window.addEventListener("pointercancel", onEnd, true);
  }

  function trackMove(clientX: number) {
    const g = gestureRef.current;
    if (g.pointerId === null) return;

    if (!g.isDragging) {
      if (Math.abs(clientX - g.startX) <= DRAG_THRESHOLD_PX) return;
      g.isDragging = true;
      // The click after a slide must not select the segment it ends on twice.
      suppressClickRef.current = true;
      if (thumbRef.current) {
        thumbRef.current.dataset.dragging = "true";
      }
      const track = trackRef.current;
      if (track && typeof track.setPointerCapture === "function") {
        try {
          track.setPointerCapture(g.pointerId);
        } catch {
          // Synthetic pointer events may not carry a capturable pointer id.
        }
      }
    }

    const pos = pointerToTrack(clientX);
    if (!pos) return;

    thumbRef.current?.style.setProperty("--thumb-x", `${pos.clampedX}px`);

    const currentHighlighted = g.previewIndex ?? activeIndexRef.current;
    if (pos.index !== currentHighlighted) {
      g.previewIndex = pos.index;
      setPreviewIndex(pos.index);
    }
  }

  function finishDrag(clientX: number) {
    const lastPreview = gestureRef.current.previewIndex;
    const targetIndex = pointerToTrack(clientX)?.index ?? lastPreview ?? activeIndexRef.current;
    const track = trackRef.current;
    const pointerId = gestureRef.current.pointerId;
    endPress();
    if (track && pointerId !== null) releaseCapture(track, pointerId);

    const { segmentWidth } = metricsRef.current;
    if (segmentWidth > 0) {
      setThumbX(thumbRef.current, targetIndex * segmentWidth, false);
    }
    scheduleClearClickSuppression();

    const nextMode = MODES[targetIndex]?.id;
    if (nextMode && nextMode !== modeRef.current) {
      onModeChange(nextMode);
    }
  }

  function handleLostPointerCapture(e: React.PointerEvent<HTMLDivElement>) {
    const g = gestureRef.current;
    // A touch starts captured by the button under the finger. Moving capture
    // to the track fires lostpointercapture on that button, and it bubbles up
    // here. Only the track itself losing capture ends the slide. pointerup
    // releases capture too; that path is handled by the window listener.
    if (e.target !== e.currentTarget) return;
    if (g.pointerId !== e.pointerId || !g.isDragging) return;
    cancelGesture();
  }

  function handleGroupKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    // Keyboard activation must never be swallowed by a prior pointer gesture.
    suppressClickRef.current = false;

    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();

    const focusedIndex = buttonRefs.current.findIndex((el) => el === document.activeElement);
    const base = focusedIndex !== -1 ? focusedIndex : activeIndex;
    const nextIndex = clampIndex(e.key === "ArrowRight" ? base + 1 : base - 1);

    buttonRefs.current[nextIndex]?.focus();
    const nextMode = MODES[nextIndex]?.id;
    if (nextMode && nextMode !== mode) {
      onModeChange(nextMode);
    }
  }

  function handleButtonClick(targetMode: Mode) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (targetMode !== mode) {
      onModeChange(targetMode);
    }
  }

  const highlightedIndex = previewIndex ?? activeIndex;
  const thumbRestStyle = {
    "--thumb-rest": `${activeIndex * 100}%`,
  } as CSSProperties;

  return (
    <div className="mt-[14px] flex justify-center gap-[10px] @min-[760px]:mt-[30px]">
      <div
        ref={trackRef}
        role="group"
        aria-label="Mode"
        onPointerDown={handlePointerDown}
        onLostPointerCapture={handleLostPointerCapture}
        onKeyDown={handleGroupKeyDown}
        className="card-glass relative flex max-w-[330px] flex-1 touch-none select-none rounded-full p-[5px]"
      >
        <div
          ref={thumbRef}
          aria-hidden="true"
          data-pressed={pressed ? "true" : "false"}
          style={thumbRestStyle}
          className="mode-thumb pointer-events-none absolute top-[5px] left-[5px] h-[40px] w-[calc((100%-10px)/3)] rounded-full"
        />
        {MODES.map((m, index) => (
          <button
            key={m.id}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            aria-pressed={mode === m.id}
            onClick={() => handleButtonClick(m.id)}
            className={[
              "relative z-[1] flex-1 rounded-full text-center text-[14px] leading-[40px] transition-colors duration-200",
              highlightedIndex === index ? "font-medium text-ink" : "text-quiet",
            ].join(" ")}
          >
            {m.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        data-mic-button
        onClick={running ? onStop : onStart}
        aria-label={running ? "Stop listening" : "Start listening"}
        className="grid h-[50px] w-[50px] flex-none place-items-center rounded-full border-0 bg-ink text-on-ink"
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
