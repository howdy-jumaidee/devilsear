// Registers the service worker that lets the app open without a connection.
// Production only: dev mode has no worker to register, and Vercel previews
// sit behind a login that refuses the file, so every failure is swallowed on
// purpose. Offline support is a bonus, never a crash.
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;

  const register = () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Previews and locked down browsers refuse the file. Not worth
      // surfacing.
    });
  };

  // Wait for load so the registration never competes with the first render.
  if (document.readyState === "complete") {
    register();
  } else {
    window.addEventListener("load", register, { once: true });
  }
}
