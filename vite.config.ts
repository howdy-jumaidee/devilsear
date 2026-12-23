import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

// Share images need a full address. Set SITE_URL to override the domain Vercel provides.
const vercelDomain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const siteUrl = process.env.SITE_URL ?? (vercelDomain ? `https://${vercelDomain}` : "");

export default defineConfig({
  define: {
    __SITE_URL__: JSON.stringify(siteUrl.replace(/\/$/, "")),
    __ON_VERCEL__: JSON.stringify(Boolean(process.env.VERCEL)),
  },
  resolve: { dedupe: ["react", "react-dom"] },
  plugins: [
    tsConfigPaths(),
    tailwindcss(),
    // src/server.ts wraps the default server entry with our error page.
    tanstackStart({ server: { entry: "server" } }),
    // Picks the Vercel output on Vercel and a plain Node server elsewhere.
    nitro(),
    viteReact(),
  ],
});
