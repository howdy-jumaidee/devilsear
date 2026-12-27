import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { Analytics } from "@vercel/analytics/react";
import { useEffect, type ReactNode } from "react";

import { registerServiceWorker } from "../lib/register-sw";
import { THEME_BOOT_SCRIPT, THEME_COLORS } from "../lib/theme";

// The one address search engines and AI crawlers should index. Fixed, so a
// Vercel preview or a redirected domain still names the main address.
const CANONICAL_URL = "https://devilsear.johnnydevils.com";
import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-glass px-4">
      <div className="max-w-md text-center">
        <h1 className="font-sans text-7xl text-ink">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-ink">Page not found</h2>
        <p className="mt-2 text-sm text-quiet">This trail runs cold. Head back to the saloon.</p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-ink px-4 py-2 text-sm font-medium text-on-ink transition-colors hover:bg-ink/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-glass px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-ink">Broke a string</h1>
        <p className="mt-2 text-sm text-quiet">Something went sideways. Try again or head home.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-ink px-4 py-2 text-sm font-medium text-on-ink transition-colors hover:bg-ink/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-hair bg-glass px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-glass"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Devil's Ear — Tuner, Note & Chord" },
      {
        name: "description",
        content:
          "Tune your guitar, find the right note and chord. A browser audio tool by Johnny Devils.",
      },
      { name: "author", content: "Johnny Devils" },
      // One tag, set to the active theme by THEME_BOOT_SCRIPT.
      { name: "theme-color", content: THEME_COLORS.light },
      { name: "apple-mobile-web-app-title", content: "Devil's Ear" },
      { property: "og:title", content: "Devil's Ear — Tuner, Note & Chord" },
      {
        property: "og:description",
        content:
          "Tune your guitar, find the right note and chord. A browser audio tool by Johnny Devils.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: CANONICAL_URL },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Devil's Ear — Tuner, Note & Chord" },
      {
        name: "twitter:description",
        content:
          "Tune your guitar, find the right note and chord. A browser audio tool by Johnny Devils.",
      },
      { property: "og:image", content: `${__SITE_URL__}/og.png` },
      { name: "twitter:image", content: `${__SITE_URL__}/og.png` },
    ],
    links: [
      { rel: "canonical", href: `${CANONICAL_URL}/` },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      {
        rel: "preload",
        href: "/fonts/geist-latin-wght-normal.woff2",
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    // data-theme is set by the boot script before React hydrates.
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        {children}
        {__ON_VERCEL__ && <Analytics />}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  useEffect(() => {
    registerServiceWorker();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
    </QueryClientProvider>
  );
}
