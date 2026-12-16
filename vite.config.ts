import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { execSync } from "node:child_process";

const commitSha = execSync("git rev-parse --short HEAD").toString().trim();

export default defineConfig({
  base: "/web-bpm/",
  define: {
    __COMMIT_SHA__: JSON.stringify(commitSha),
    __APP_VERSION__: JSON.stringify(
      process.env.npm_package_version ?? "0.0.0",
    ),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      includeAssets: ["favicon.svg"],
      manifest: {
        name: "Web BPM — Realtime Beat Tracker",
        short_name: "Web BPM",
        description:
          "Track beats per minute in realtime from your microphone. Built for live musicians.",
        theme_color: "#560d1c",
        background_color: "#560d1c",
        display: "standalone",
        orientation: "portrait",
        start_url: "/web-bpm/",
        scope: "/web-bpm/",
        icons: [
          {
            src: "icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "icon-512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        // autoUpdate only sets these itself when it also registers the worker.
        // Without them a new version waits until every tab is closed.
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
      },
    }),
  ],
});
