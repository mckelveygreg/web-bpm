import { defineConfig, devices } from "@playwright/test";

// Not 4173, so this can run while `yarn preview` is open. Set E2E_PORT to run two worktrees at once.
const PORT = Number(process.env.E2E_PORT ?? 4183);
const url = `http://localhost:${PORT}/web-bpm/`;

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts", // Vitest claims *.test.ts and *.spec.ts
  timeout: 60_000, // the tracker needs several seconds of audio
  forbidOnly: !!process.env.CI,
  use: {
    ...devices["Pixel 7"],
    baseURL: url,
    trace: "retain-on-failure",
  },
  webServer: {
    // The built app, because only a build has the service worker.
    command: `yarn build && yarn preview --port ${PORT} --strictPort`,
    url,
    timeout: 120_000,
  },
});
