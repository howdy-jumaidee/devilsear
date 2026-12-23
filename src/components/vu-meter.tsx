import { useEffect, useState } from "react";

/* --------------------- Vintage tube-amp VU meter ------------------------ */

export function VuMeter({
  cents,
  inTune,
  noteName,
  noteOctave,
  active,
  hz,
}: {
  cents: number | null;
  inTune: boolean;
  noteName: string;
  noteOctave: number | string;
  active: boolean;
  hz: number | null;
}) {
  // Needle angle: -50 cents => -45deg, +50 cents => +45deg. Clamp.
  const targetAngle = cents == null ? 0 : Math.max(-45, Math.min(45, (cents / 50) * 45));

  // Damped needle (spring settle). Skip animation for reduced-motion users.
  const [angle, setAngle] = useState(0);
  useEffect(() => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setAngle(targetAngle);
      return;
    }
    let raf = 0;
    let current = angle;
    let velocity = 0;
    const stiffness = 0.14;
    const damping = 0.72;
    const step = () => {
      const force = (targetAngle - current) * stiffness;
      velocity = (velocity + force) * damping;
      current = current + velocity;
      setAngle(current);
      if (Math.abs(velocity) > 0.02 || Math.abs(targetAngle - current) > 0.1) {
        raf = requestAnimationFrame(step);
      } else {
        setAngle(targetAngle);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetAngle]);

  const statusText = !active
    ? "Play a string"
    : inTune
      ? "In tune"
      : cents != null
        ? `${cents > 0 ? "+" : ""}${cents} cents ${cents > 0 ? "sharp" : "flat"}`
        : "Play a string";

  return (
    <div className="mx-auto w-full max-w-md">
      {/* Faceplate */}
      <div
        className={[
          "relative rounded-md border-2 p-4 transition-colors",
          "shadow-[0_2px_0_rgba(0,0,0,0.15),inset_0_1px_0_rgba(255,255,255,0.5),inset_0_-14px_28px_rgba(0,0,0,0.12)]",
          inTune ? "border-red/70" : "border-quiet/60",
        ].join(" ")}
        style={{
          background: inTune
            ? "radial-gradient(ellipse at 50% 30%, rgba(218,65,67,0.14) 0%, rgba(237,232,222,0.9) 55%, rgba(237,232,222,0.95) 100%)"
            : "radial-gradient(ellipse at 50% 30%, rgba(237,232,222,0.95) 0%, rgba(220,214,200,0.95) 100%)",
        }}
      >
        {/* corner rivets */}
        <span className="absolute left-2 top-2 h-1.5 w-1.5 rounded-full bg-quiet/50 shadow-[inset_0_1px_1px_rgba(0,0,0,0.4)]" />
        <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-quiet/50 shadow-[inset_0_1px_1px_rgba(0,0,0,0.4)]" />
        <span className="absolute left-2 bottom-2 h-1.5 w-1.5 rounded-full bg-quiet/50 shadow-[inset_0_1px_1px_rgba(0,0,0,0.4)]" />
        <span className="absolute right-2 bottom-2 h-1.5 w-1.5 rounded-full bg-quiet/50 shadow-[inset_0_1px_1px_rgba(0,0,0,0.4)]" />

        {/* Big note readout — the main event */}
        <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
          <div className="text-center">
            <div
              className={[
                "font-sans leading-none transition-colors",
                active ? (inTune ? "text-red" : "text-ink") : "text-soft/40",
              ].join(" ")}
              style={{
                fontSize: "clamp(3.5rem, 14vw, 5.5rem)",
                textShadow: inTune ? "0 0 24px rgba(218,65,67,0.55)" : "0 1px 0 rgba(0,0,0,0.08)",
              }}
            >
              {noteName}
              {active && noteOctave !== "" && (
                <sub className="ml-1 font-sans text-base tracking-normal align-baseline text-quiet">
                  {noteOctave}
                </sub>
              )}
            </div>
            {active && inTune && (
              <div className="mt-0.5 inline-block rounded-sm border border-red/70 bg-red/10 px-1.5 py-0.5 font-sans text-[0.55rem] uppercase tracking-[0.3em] text-red">
                In Tune
              </div>
            )}
          </div>
        </div>

        {/* Meter arc SVG */}
        <svg viewBox="0 0 200 120" className="mt-24 h-auto w-full" aria-hidden="true">
          {/* subtle glass highlight */}
          <defs>
            <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(255,255,255,0.35)" />
              <stop offset="60%" stopColor="rgba(255,255,255,0)" />
            </linearGradient>
            <radialGradient id="glow" cx="50%" cy="100%" r="60%">
              <stop offset="0%" stopColor="rgba(218,65,67,0.45)" />
              <stop offset="70%" stopColor="rgba(218,65,67,0)" />
            </radialGradient>
          </defs>

          {inTune && <rect x="0" y="0" width="200" height="120" fill="url(#glow)" />}

          {/* tick marks */}
          {Array.from({ length: 21 }).map((_, i) => {
            const t = (i - 10) / 10; // -1..1
            const a = (t * 45 * Math.PI) / 180;
            const r1 = 92;
            const isCenter = i === 10;
            const isMajor = i % 5 === 0;
            const r2 = isCenter ? 70 : isMajor ? 76 : 82;
            const cx = 100 + Math.sin(a) * r1;
            const cy = 112 - Math.cos(a) * r1;
            const cx2 = 100 + Math.sin(a) * r2;
            const cy2 = 112 - Math.cos(a) * r2;
            return (
              <line
                key={i}
                x1={cx}
                y1={cy}
                x2={cx2}
                y2={cy2}
                stroke={isCenter ? "var(--red)" : "var(--ink)"}
                strokeWidth={isCenter ? 2 : isMajor ? 1.2 : 0.6}
                opacity={isCenter ? 1 : isMajor ? 0.85 : 0.55}
                strokeLinecap="round"
              />
            );
          })}

          {/* scale labels */}
          <text
            x="18"
            y="108"
            fontSize="6"
            fill="var(--quiet)"
            fontFamily="Geist"
            letterSpacing="1"
          >
            −50
          </text>
          <text
            x="168"
            y="108"
            fontSize="6"
            fill="var(--quiet)"
            fontFamily="Geist"
            letterSpacing="1"
          >
            +50
          </text>
          <text
            x="100"
            y="60"
            fontSize="5"
            fill="var(--quiet)"
            fontFamily="Geist"
            letterSpacing="2"
            textAnchor="middle"
          >
            CENTS
          </text>

          {/* Needle */}
          <g
            style={{
              transform: `rotate(${angle}deg)`,
              transformOrigin: "100px 112px",
              transition: "none",
              filter: inTune
                ? "drop-shadow(0 0 8px rgba(218,65,67,0.85))"
                : "drop-shadow(0 1px 1px rgba(0,0,0,0.35))",
            }}
          >
            <polygon points="99.4,112 100.6,112 100.15,26 99.85,26" fill="var(--ink)" />
            <polygon points="99.85,26 100.15,26 100,18" fill="var(--red)" />
          </g>

          {/* pivot cap */}
          <circle cx="100" cy="112" r="6" fill="var(--ink)" />
          <circle cx="100" cy="112" r="3" fill="var(--quiet)" />
          <circle cx="100" cy="110.5" r="1" fill="rgba(255,255,255,0.5)" />

          {/* glass highlight */}
          <rect x="0" y="0" width="200" height="60" fill="url(#glass)" opacity="0.5" />
        </svg>

        {/* Status line */}
        <div role="status" aria-live="polite" className="mt-1 text-center">
          <div className="font-sans text-xs uppercase tracking-[0.3em] text-quiet">
            {statusText}
          </div>
          {active && hz != null && (
            <div className="font-sans text-[0.65rem] text-quiet/70">{hz.toFixed(1)} Hz</div>
          )}
        </div>
      </div>
    </div>
  );
}
