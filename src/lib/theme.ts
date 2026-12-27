export type Theme = "light" | "dark";

export const THEME_KEY = "devilsear-theme";
export const THEME_COLORS: Record<Theme, string> = { light: "#c9cacd", dark: "#0e0e10" };

/**
 * Runs inline in <head> before the first paint, so the page never flashes the
 * wrong colours. A saved choice wins; without one, the system setting decides
 * and is followed live. Kept as a plain string: it runs before any bundle.
 */
export const THEME_BOOT_SCRIPT = `(function(){
var k=${JSON.stringify(THEME_KEY)},c=${JSON.stringify(THEME_COLORS)};
var m=window.matchMedia("(prefers-color-scheme: dark)");
function saved(){try{var v=localStorage.getItem(k);return v==="light"||v==="dark"?v:null}catch(e){return null}}
function apply(){var t=saved()||(m.matches?"dark":"light");document.documentElement.dataset.theme=t;
var ms=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<ms.length;i++)ms[i].setAttribute("content",c[t]);}
apply();m.addEventListener("change",function(){if(!saved())apply()});
})();`;

export function readTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.setAttribute("content", THEME_COLORS[theme]);
  }
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Private mode can refuse storage. The choice then lasts for this visit.
  }
}
