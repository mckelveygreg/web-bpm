/// <reference lib="dom" />
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { microphoneStates, playBand } from "./generated-band";

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Sessions" }).click();
  await page.getByRole("button", { name: "Settings" }).click();
}

/** Adds sessions to the storage, which the app makes when it first opens the list. */
async function addSessions(page: Page, stars: boolean[]) {
  await page.getByRole("button", { name: "Sessions" }).click();
  await expect(page.getByText("No sessions")).toBeVisible();
  await page.evaluate(async (stars) => {
    const opening = indexedDB.open("web-bpm");
    await new Promise((resolve) => (opening.onsuccess = resolve));
    const saving = opening.result.transaction("sessions", "readwrite");
    stars.forEach((starred, i) =>
      saving.objectStore("sessions").put({
        id: `session-${i}`,
        starred,
        name: "",
        venue: "",
        genre: "",
        notes: "",
        createdAt: new Date(2026, 10, i + 1),
        duration: 60_000,
        targetBpm: null,
        bpmTimeSeries: [],
        audioBlob: new Blob([new Uint8Array(1_500_000)]),
      }),
    );
    await new Promise((resolve) => (saving.oncomplete = resolve));
    opening.result.close();
  }, stars);
}

test("everything in Settings fits, with the way back to a running session", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await playBand(page, 117);
  await page.goto("./");
  await addSessions(page, [true, false, false]);
  await page.getByRole("button", { name: "Live" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await openSettings(page);
  await page.getByRole("switch", { name: "Record audio" }).click();

  await expect(page.getByText(/^This session is still recording/)).toBeInViewport({ ratio: 1 });
  await expect(page.getByText(/^Version .+\(.+\)$/)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("link", { name: "Source on GitHub" })).toBeInViewport({ ratio: 1 });
  for (const name of ["Live · running", "Sessions", "Tuner", "Delete unstarred", "Check for update"]) {
    await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

  await page.getByRole("button", { name: "Live · running" }).click();
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
});

test("a session recorded with audio off saves without it, after a reload too", async ({ page }) => {
  await playBand(page, 117);
  await page.goto("./");
  await openSettings(page);
  await page.getByRole("switch", { name: "Record audio" }).click();

  await page.reload();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("0:02")).toBeVisible();
  await expect(page.getByText("Recording", { exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText(/^Session saved/)).toBeVisible();

  await page.getByRole("button", { name: "Sessions" }).click();
  await page.getByText("No steady tempo").click();
  await expect(page.getByRole("slider", { name: "Moment" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Play" })).toBeHidden();
});

test("deletes the unstarred sessions together, and they stay deleted", async ({ page }) => {
  await page.goto("./");
  await addSessions(page, [true, false, false]);
  await page.reload();
  await openSettings(page);
  await expect(page.getByText("4.3 MB")).toBeVisible();

  await page.getByRole("button", { name: "Delete unstarred" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete 2 unstarred sessions for good?" });
  await dialog.getByRole("button", { name: "Keep" }).click();
  await expect(page.getByText("in 3 sessions")).toBeVisible();
  await page.getByRole("button", { name: "Delete unstarred" }).click();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("1.4 MB")).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Sessions" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(1);
});

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

/** Serves the built app from its own address, so that a new version can be published there. */
async function hostApp() {
  let version = 1;
  const server = createServer((request, response) => {
    const path = new URL(request.url!, "http://localhost").pathname.replace("/web-bpm/", "") || "index.html";
    readFile(new URL(`../dist/${path}`, import.meta.url)).then(
      (file) => {
        response.setHeader("Content-Type", TYPES[extname(path)] ?? "text/plain");
        response.end(path === "sw.js" ? `${file.toString()}\n// version ${version}` : file);
      },
      () => response.writeHead(404).end(),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
  return {
    url: `http://localhost:${(server.address() as AddressInfo).port}/web-bpm/`,
    publish: () => version++,
    close: () => server.close(),
  };
}

test("an update waits for the running session to save, then loads", async ({ page }) => {
  const app = await hostApp();
  await playBand(page, 117);
  await page.goto(app.url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  // Gone once the page reloads.
  await page.evaluate(() => Object.assign(window, { isSamePage: true }));
  const isSamePage = () => page.evaluate(() => "isSamePage" in window);

  await page.getByRole("button", { name: "Start" }).click();
  await openSettings(page);
  await page.getByRole("button", { name: "Check for update" }).click();
  await expect(page.getByText("This is the latest version.")).toBeVisible();

  app.publish();
  await page.getByRole("button", { name: "Check for update" }).click();
  await expect(page.getByText("Update ready. It loads after this session.")).toBeVisible();
  await page.getByRole("button", { name: "Live · running" }).click();
  expect(await microphoneStates(page)).toEqual(["live"]);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText(/^Session saved/)).toBeVisible();
  expect(await isSamePage()).toBe(true);

  await expect.poll(isSamePage, { timeout: 10_000 }).toBe(false);
  await page.getByRole("button", { name: "Sessions" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(1);
  app.close();
});
