/// <reference lib="dom" />
import { expect, test, type Page } from "@playwright/test";
import { isPlaying, listenToPlayback, playRisingBand, secondHeard } from "./generated-band";

/** The strip below its ruler shows this much. */
const SECONDS_SHOWN = 150;
const RULER_HEIGHT = 46;

const strip = (page: Page) => page.getByRole("slider", { name: "Moment" });

async function moment(page: Page): Promise<number> {
  return Number(await strip(page).getAttribute("aria-valuenow"));
}

/** Pulls the paper down by this many seconds, or up for fewer. */
async function dragBy(page: Page, seconds: number) {
  const box = (await strip(page).boundingBox())!;
  const pixels = (seconds * (box.height - RULER_HEIGHT)) / SECONDS_SHOWN;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + pixels, { steps: 5 });
  await page.mouse.up();
}

/** Puts sessions in storage the way an earlier version of the app did. */
async function store(page: Page, sessions: object[]) {
  // A page of this site that doesn't run the app, so that nothing else opens the storage.
  await page.goto("./fonts/league-gothic.LICENSE.txt");
  await page.evaluate(async (sessions) => {
    const opening = indexedDB.open("web-bpm", 1);
    opening.onupgradeneeded = () => {
      const store = opening.result.createObjectStore("sessions", { keyPath: "id" });
      store.createIndex("by-created", "createdAt");
    };
    await new Promise((resolve) => (opening.onsuccess = resolve));
    const saving = opening.result.transaction("sessions", "readwrite");
    for (const session of sessions) saving.objectStore("sessions").put(session);
    await new Promise((resolve) => (saving.oncomplete = resolve));
    opening.result.close();
  }, sessions);
}

/** As main saved it before the redesign: no target or settling on its readings. */
const oldSession = {
  id: "old",
  name: "Barn dance",
  venue: "The Old Mill",
  genre: "Old-time",
  notes: "Second tune ran away from us",
  createdAt: new Date(2026, 4, 9, 19, 30),
  duration: 240_000,
  targetBpm: 112,
  bpmTimeSeries: Array.from({ length: 239 }, (_, i) => ({
    timestamp: (i + 1) * 1000,
    bpm: i < 5 ? null : 112 + Math.round(i / 6) / 10,
    confidence: 0.9,
  })),
};

test("dragging along a saved session moves its audio there, and the strip follows it", async ({ page }) => {
  await playRisingBand(page, 117);
  await listenToPlayback(page);
  await page.goto("./");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("0:20")).toBeVisible({ timeout: 40_000 });
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText(/^Session saved/)).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Sessions" }).click();
  await page.getByText(/^11[67] BPM$/).click();
  expect(await moment(page)).toBe(0);

  const hearsItsMoment = async () =>
    Math.abs((await secondHeard(page)) - (await moment(page)));

  await dragBy(page, 14.5);
  expect(await moment(page)).toBe(14);
  await page.getByRole("button", { name: "Play" }).click();
  await expect.poll(() => moment(page)).toBeGreaterThanOrEqual(15);
  await expect.poll(hearsItsMoment).toBeLessThan(1);

  await dragBy(page, -10);
  expect(await moment(page)).toBeLessThan(9);
  expect(await isPlaying(page)).toBe(true);
  await expect.poll(hearsItsMoment).toBeLessThan(1);

  await page.getByRole("button", { name: "Pause" }).click();
  expect(await isPlaying(page)).toBe(false);
  const paused = await moment(page);
  await page.getByRole("button", { name: "Play" }).click();
  await expect.poll(() => moment(page)).toBeGreaterThan(paused);

  // Past the end of the paper is the end of the audio.
  await dragBy(page, 60);
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  expect(await moment(page)).toBeGreaterThan(18);
  expect(await moment(page)).toBeLessThan(25);

  await page.getByRole("button", { name: "Play" }).click();
  await expect.poll(() => isPlaying(page)).toBe(true);
  await page.getByRole("button", { name: "Sessions" }).click();
  expect(await isPlaying(page)).toBe(false);
});

test("a session saved before the redesign opens with everything it had", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await store(page, [oldSession]);
  await page.goto("./");
  await page.getByRole("button", { name: "Sessions" }).click();
  await page.getByText("114 BPM").click();

  for (const words of ["Barn dance", "The Old Mill", "Old-time", "Second tune ran away from us", "Target 112"]) {
    await expect(page.getByText(words)).toBeInViewport({ ratio: 1 });
  }
  await expect(page.getByRole("button", { name: "Play" })).toBeHidden();
  await expect(strip(page)).toBeInViewport({ ratio: 1 });
  expect((await strip(page).boundingBox())!.height).toBeGreaterThan(200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

  // Without audio there is still paper to wind.
  await dragBy(page, 60.5);
  await expect(strip(page)).toHaveAttribute("aria-valuetext", "1:00, 113 BPM, target 112");
});

const openSessions = async (page: Page) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Sessions" }).click();
};
const row = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });

test("a name, notes and a star given to a recorded session last, and its audio still plays", async ({ page }) => {
  await playRisingBand(page, 117);
  await listenToPlayback(page);
  await page.goto("./");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("0:20")).toBeVisible({ timeout: 40_000 });
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText(/^Session saved/)).toBeVisible();
  await page.getByRole("button", { name: "Sessions" }).click();
  await page.getByText(/^11[67] BPM$/).click();

  // Edited while it plays, which carries on.
  await page.getByRole("button", { name: "Play" }).click();
  await expect.poll(() => moment(page)).toBeGreaterThanOrEqual(1);
  await page.getByRole("button", { name: "Name and notes" }).click();
  await expect(page.getByRole("textbox")).toHaveCount(2);
  await page.getByRole("textbox", { name: "Name" }).fill("Porch");
  await page.getByRole("textbox", { name: "Notes" }).fill("Rushed the bridge");
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Star" }).click();
  expect(await isPlaying(page)).toBe(true);
  expect(await moment(page)).toBeGreaterThanOrEqual(1);

  await page.getByRole("button", { name: "Sessions" }).click();
  await expect(row(page, "Porch").getByText("Starred")).toBeVisible();

  await openSessions(page);
  await expect(row(page, "Porch").getByText("Starred")).toBeVisible();
  await row(page, "Porch").click();
  await expect(page.getByText("Rushed the bridge")).toBeVisible();
  await expect(page.getByText(/^11[67] BPM$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Starred" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Play" }).click();
  await expect.poll(() => moment(page)).toBeGreaterThanOrEqual(1);
  expect(await isPlaying(page)).toBe(true);
});

test("edits made all at once are all kept, with everything the session had", async ({ page }) => {
  await store(page, [oldSession]);
  await openSessions(page);
  await row(page, "Barn dance").click();
  await page.getByRole("button", { name: "Name and notes" }).click();

  // In one go, without giving storage a chance to finish any of them, and then leaving.
  await page.evaluate(() => {
    const type = (field: HTMLInputElement | HTMLTextAreaElement, words: string) => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, words);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const press = (words: string) =>
      [...document.querySelectorAll("button")].find((button) => button.textContent === words)!.click();
    type(document.querySelector("input")!, "Porch");
    type(document.querySelector("textarea")!, "Better");
    press("Star");
    press("Sessions");
  });
  await expect(row(page, "Porch").getByText("Starred")).toBeVisible();

  await openSessions(page);
  await row(page, "Porch").click();
  for (const words of ["Better", "The Old Mill", "Old-time", "114 BPM", "Target 112"]) {
    await expect(page.getByText(words)).toBeVisible();
  }
});

test("closing the app straight after typing loses nothing", async ({ page }) => {
  await store(page, [oldSession]);
  await openSessions(page);
  await row(page, "Barn dance").click();
  await page.getByRole("button", { name: "Name and notes" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Porch");
  await page.reload();

  await page.getByRole("button", { name: "Sessions" }).click();
  await row(page, "Porch").click();
  await expect(page.getByText("Second tune ran away from us")).toBeVisible();
  await expect(page.getByText("114 BPM")).toBeVisible();

  // Done with, so it can't come back over a later name.
  await page.getByRole("button", { name: "Name and notes" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Kitchen");
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Sessions" }).click();
  await expect(row(page, "Kitchen")).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage))).not.toContain("unsavedEdits:old");
  await openSessions(page);
  await expect(row(page, "Kitchen")).toBeVisible();
});

test("a session is deleted from inside it, once that is confirmed", async ({ page }) => {
  await store(page, [oldSession, { ...oldSession, id: "older", name: "Porch", createdAt: new Date(2026, 3, 1) }]);
  await openSessions(page);
  await expect(page.getByRole("listitem").getByRole("button")).toHaveCount(2);
  await row(page, "Barn dance").click();

  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Keep" }).click();
  await expect(strip(page)).toBeVisible();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(row(page, "Porch")).toBeVisible();
  await expect(row(page, "Barn dance")).toBeHidden();

  await openSessions(page);
  await expect(page.getByRole("listitem")).toHaveCount(1);
});

test("the controls inside a session fit a small screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await store(page, [{ ...oldSession, starred: true }]);
  await openSessions(page);
  await row(page, "Barn dance").click();
  for (const name of ["Name and notes", "Starred", "Delete"]) {
    await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  }
  await page.getByRole("button", { name: "Name and notes" }).click();
  for (const field of ["Name", "Notes"]) {
    await expect(page.getByRole("textbox", { name: field })).toBeInViewport({ ratio: 1 });
  }
  await expect(page.getByRole("button", { name: "Done" })).toBeInViewport({ ratio: 1 });
});
