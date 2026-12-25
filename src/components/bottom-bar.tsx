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
  downIndex: number;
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
  const metricsRef = useRef<TrackMetrics>({ innerWidth: 0, segmentWidth: 0 });
  const gestureRef = useRef<GestureState>({
    pointerId: null,
    startX: 0,
    downIndex: 0,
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

  function cancelGesture() {
    const g = gestureRef.current;
    g.pointerId = null;
    g.isDragging = false;
    g.previewIndex = null;

    const thumb = thumbRef.current;
    if (thumb) {
      delete thumb.dataset.dragging;
    }
    const { segmentWidth } = metricsRef.current;
    if (segmentWidth > 0) {
      setThumbX(thumb, activeIndexRef.current * segmentWidth, false);
    }

    setPressed(false);
    setPreviewIndex(null);
    scheduleClearClickSuppression();
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (gestureRef.current.pointerId !== null) return;

    const track = trackRef.current;
    if (!track) return;

    const pos = pointerToTrack(e.clientX);
    if (!pos) return;

    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = null;
    }
    suppressClickRef.current = true;

    gestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      downIndex: pos.index,
      isDragging: false,
      previewIndex: null,
    };

    if (typeof track.setPointerCapture === "function") {
      try {
        track.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer events may not carry a capturable pointer id.
      }
    }

    setPressed(true);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const g = gestureRef.current;
    if (g.pointerId !== e.pointerId) return;

    if (!g.isDragging) {
      if (Math.abs(e.clientX - g.startX) <= DRAG_THRESHOLD_PX) return;
      g.isDragging = true;
      if (thumbRef.current) {
        thumbRef.current.dataset.dragging = "true";
      }
    }

    const pos = pointerToTrack(e.clientX);
    if (!pos) return;

    thumbRef.current?.style.setProperty("--thumb-x", `${pos.clampedX}px`);

    const currentHighlighted = g.previewIndex ?? activeIndexRef.current;
    if (pos.index !== currentHighlighted) {
      g.previewIndex = pos.index;
      setPreviewIndex(pos.index);
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const g = gestureRef.current;
    if (g.pointerId !== e.pointerId) return;

    const wasDragging = g.isDragging;
    const downIndex = g.downIndex;
    const lastPreview = g.previewIndex;

    g.pointerId = null;
    g.isDragging = false;
    g.previewIndex = null;

    releaseCapture(e.currentTarget, e.pointerId);

    const thumb = thumbRef.current;
    if (thumb) {
      delete thumb.dataset.dragging;
    }

    const targetIndex = wasDragging
      ? (pointerToTrack(e.clientX)?.index ?? lastPreview ?? activeIndexRef.current)
      : downIndex;

    if (wasDragging) {
      const { segmentWidth } = metricsRef.current;
      if (segmentWidth > 0) {
        setThumbX(thumb, targetIndex * segmentWidth, false);
      }
    }

    setPressed(false);
    setPreviewIndex(null);
    scheduleClearClickSuppression();

    const nextMode = MODES[targetIndex]?.id;
    if (nextMode && nextMode !== mode) {
      onModeChange(nextMode);
    }
  }

  function handlePointerCancel(e: React.PointerEvent<HTMLDivElement>) {
    if (gestureRef.current.pointerId !== e.pointerId) return;
    cancelGesture();
    releaseCapture(e.currentTarget, e.pointerId);
  }

  function handleLostPointerCapture(e: React.PointerEvent<HTMLDivElement>) {
    if (gestureRef.current.pointerId !== e.pointerId) return;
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
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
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
