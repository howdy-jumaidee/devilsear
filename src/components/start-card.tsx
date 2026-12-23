export function StartCard({ onStart }: { onStart: () => void }) {
  return (
    <div className="rounded-md border border-quiet/40 bg-glass/60 p-8 text-center shadow-card">
      <h2 className="font-sans text-3xl text-ink">Strike a note, Partner.</h2>
      <p className="mx-auto mt-3 max-w-md font-sans text-sm text-quiet">
        Everything runs in your browser. No recording, no uploads. Grant mic access and pluck a
        string.
      </p>
      <button
        onClick={onStart}
        className="mt-6 inline-flex items-center justify-center rounded-sm border-2 border-red bg-transparent px-6 py-3 font-sans text-lg uppercase tracking-widest text-red transition-all hover:scale-[1.02] hover:bg-red hover:text-white active:scale-[0.98] active:border-red-text active:bg-red-text active:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red"
      >
        Turn on the mic
      </button>
    </div>
  );
}
