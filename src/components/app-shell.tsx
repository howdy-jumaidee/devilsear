import type { ReactNode } from "react";

type AppShellProps = {
  top: ReactNode;
  say: ReactNode;
  note: ReactNode;
  card: ReactNode;
  bar: ReactNode;
  tuned: boolean;
};

/**
 * One markup for phone and browser, like .app and .in in the drawing.
 * The grid, the container query and the in tune wash live in styles.css
 * (.shell, .shell-grid, .shell-wash); the body gradient is the background.
 */
export function AppShell({ top, say, note, card, bar, tuned }: AppShellProps) {
  return (
    <div className="shell min-h-dvh">
      <div aria-hidden="true" className={tuned ? "shell-wash is-on" : "shell-wash"} />
      <main className="shell-grid min-h-dvh">
        <h1 className="sr-only">Devil's Ear</h1>
        <div className="[grid-area:top]">{top}</div>
        <div className="[grid-area:say]">{say}</div>
        <div className="[grid-area:note] flex items-center justify-center">{note}</div>
        <div className="[grid-area:card]">{card}</div>
        <div className="[grid-area:bar]">{bar}</div>
      </main>
    </div>
  );
}
