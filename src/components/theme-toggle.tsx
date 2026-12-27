import { useEffect, useState } from "react";
import { readTheme, setTheme, type Theme } from "../lib/theme";

/**
 * A round button that flips between light and dark. It shows a moon in light
 * mode and a sun in dark mode, the theme a tap goes to. The choice is saved;
 * until the first tap, the system setting decides.
 */
export function ThemeToggle() {
  // Light on the server and the first render, then the real value, so the
  // server HTML matches the first client render.
  const [theme, setLocal] = useState<Theme>("light");

  useEffect(() => {
    setLocal(readTheme());
    // The boot script follows the system setting until a choice is saved.
    const mo = new MutationObserver(() => setLocal(readTheme()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);

  const next: Theme = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={next === "dark" ? "Switch to dark mode" : "Switch to light mode"}
      title={next === "dark" ? "Dark mode" : "Light mode"}
      className="grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-full text-quiet hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      {next === "dark" ? (
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M13.5 9.6A5.8 5.8 0 0 1 6.4 2.5a5.8 5.8 0 1 0 7.1 7.1Z" />
        </svg>
      ) : (
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="8" cy="8" r="3" />
          <path d="M8 1.2v1.4M8 13.4v1.4M1.2 8h1.4M13.4 8h1.4M3.2 3.2l1 1M11.8 11.8l1 1M3.2 12.8l1-1M11.8 4.2l1-1" />
        </svg>
      )}
    </button>
  );
}
