/// <reference lib="dom" />
import { expect, test, type Locator, type Page } from "@playwright/test";
import { holdNote, playBand } from "./generated-band";
import { oldSession, store } from "./stored-sessions";

test.use({ viewport: { width: 360, height: 600 } });

/** Every control on the screen, or in the dialog over it, that can't be seen and pressed whole. */
function controlsThatDontFit(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const within = document.querySelector("dialog[open]") ?? document;
    const controls = [...within.querySelectorAll<HTMLElement>("button, a, input, textarea, [role=slider]")];
    const problems = controls.flatMap((control) => {
      const name = control.ariaLabel ?? control.textContent ?? control.tagName;
      // Rows scroll, so they only have to fit across.
      const scrolls = control.closest("li") !== null;
      const { left, right, top, bottom, width } = control.getBoundingClientRect();
      if (width === 0 || left < 0 || right > innerWidth) return [`${name}: off the side`];
      if (scrolls) return [];
      if (top < 0 || bottom > innerHeight) return [`${name}: off the top or bottom`];
      const inset = 4;
      const isCovered = [
        [left + inset, top + inset],
        [right - inset, top + inset],
        [left + inset, bottom - inset],
        [right - inset, bottom - inset],
      ].some(([x, y]) => {
        const hit = document.elementFromPoint(x!, y!);
        return !control.contains(hit);
      });
      if (isCovered) return [`${name}: covered`];
      // What is typed in a field scrolls.
      const isField = control.matches("input, textarea");
      return !isField && control.scrollWidth > control.clientWidth + 1 ? [`${name}: words cut off`] : [];
    });
    if (controls.length === 0) problems.push("no controls");
    if (document.documentElement.scrollWidth > innerWidth) problems.push("the page scrolls sideways");
    return problems;
  });
}

const fits = (page: Page) => expect.poll(() => controlsThatDontFit(page)).toEqual([]);
const press = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true }).click();

/** The words at the top are whole, each on one line. A narrow screen may put Recording below the others. */
async function recordingIsSaid(page: Page) {
  await expect(page.getByText("Recording", { exact: true })).toBeInViewport({ ratio: 1 });
  const bar = await page.getByRole("navigation", { name: "Screens" }).evaluate((bar) => ({
    overflow: bar.scrollWidth - bar.clientWidth,
    heights: [...bar.children].map((child) => child.getBoundingClientRect().height),
  }));
  expect(bar.overflow).toBe(0);
  expect(Math.max(...bar.heights)).toBe(48);
}

const suggestInstalling = (page: Page) =>
  page.evaluate(() => void window.dispatchEvent(new Event("beforeinstallprompt")));

test("Live fits before a session, whatever is on", async ({ page }) => {
  await page.goto("./");
  await fits(page);
  await press(page, "Set a target");
  await fits(page);
  await press(page, "Faster");
  await fits(page);
  await press(page, "Done");
  await fits(page);

  await press(page, "Pulse");
  await press(page, "Clicks");
  await fits(page);
  await press(page, "Target 121");
  await fits(page);
  await suggestInstalling(page);
  await expect(page.getByRole("button", { name: "Install" })).toBeVisible();
  await fits(page);
  await press(page, "Done");
  await fits(page);
});

test("Live fits while the microphone is awaited, and once it is refused", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("targetBpm", "120");
    navigator.mediaDevices.getUserMedia = () =>
      new Promise((_, reject) => {
        window.addEventListener("refuse", () => reject(new DOMException("No", "NotAllowedError")));
      });
  });
  await page.goto("./");
  await suggestInstalling(page);
  await press(page, "Start");
  await expect(page.getByText("Waiting for the microphone")).toBeVisible();
  await fits(page);

  await page.evaluate(() => void window.dispatchEvent(new Event("refuse")));
  await expect(page.getByText(/^The microphone is blocked/)).toBeInViewport({ ratio: 1 });
  await fits(page);
  await press(page, "Target 120");
  await fits(page);
});

test("a session fits in both views, with every screen it runs behind", async ({ page }) => {
  await playBand(page, 117);
  await page.addInitScript(() => localStorage.setItem("targetBpm", "120"));
  await page.goto("./");
  await press(page, "Start");
  await fits(page);
  await press(page, "Show the paper strip");
  await fits(page);
  await press(page, "Float BPM");
  await expect(page.getByRole("button", { name: "Close window" })).toBeVisible();
  await fits(page);
  await expect(page.getByText("3 behind")).toBeVisible({ timeout: 30_000 });
  await fits(page);
  await press(page, "Show the big number");
  await fits(page);

  await press(page, "Target 120");
  await press(page, "Pulse");
  await fits(page);
  await press(page, "Tuner");
  await fits(page);
  await recordingIsSaid(page);
  await press(page, "Sessions");
  await fits(page);
  await recordingIsSaid(page);
  await press(page, "Settings");
  await recordingIsSaid(page);
  await page.getByRole("switch", { name: "Record audio" }).click();
  await expect(page.getByText(/^This session is still recording/)).toBeVisible();
  await fits(page);

  await press(page, "Live · running");
  await press(page, "Stop");
  await expect(page.getByText(/^Session saved/)).toBeVisible();
  await suggestInstalling(page);
  await fits(page);
});

test("the pulse's dot stays in line with the top bar below a phone's notch", async ({ page }) => {
  const phone = await page.context().newCDPSession(page);
  await phone.send("Emulation.setSafeAreaInsetsOverride" as never, { insets: { top: 47 } } as never);
  await page.addInitScript(() => localStorage.setItem("targetBpm", "120"));
  await page.goto("./");
  await press(page, "Pulse");

  const middle = async (locator: Locator) => {
    const { y, height } = (await locator.boundingBox())!;
    return y + height / 2;
  };
  const bar = await middle(page.getByRole("button", { name: "Tuner" }));
  expect(bar).toBeGreaterThan(47);
  expect(Math.abs((await middle(page.getByTestId("pulse-dot"))) - bar)).toBeLessThanOrEqual(1);
});

test("the tuner fits, listening or refused", async ({ page }) => {
  await holdNote(page, 372.5); // F sharp, 12 cents sharp
  await page.goto("./");
  await suggestInstalling(page);
  await press(page, "Tuner");
  await expect(page.getByText("12 cents sharp")).toBeInViewport({ ratio: 1 });
  await fits(page);
  await press(page, "Sharp");
  await press(page, "A");
  await expect(page.getByText("Not listening")).toBeVisible();
  await fits(page);

  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("No", "NotAllowedError");
    };
  });
  await press(page, "Live");
  await press(page, "Tuner");
  await expect(page.getByText(/^The microphone is blocked/)).toBeInViewport({ ratio: 1 });
  await fits(page);
});

test("saved sessions fit, however long their names and notes", async ({ page }) => {
  const long = {
    ...oldSession,
    name: "Saturday night at the Old Mill with the whole band, two fiddles and a borrowed bass",
    venue: "The Old Mill, upstairs in the long room",
    notes: "Second tune ran away from us, and the fourth.\n".repeat(20),
  };
  await store(page, [long, { ...oldSession, id: "short", name: "", starred: true }], 1);
  await page.goto("./");
  await suggestInstalling(page);
  await press(page, "Sessions");
  await expect(page.getByRole("listitem")).toHaveCount(2);
  await fits(page);

  await page.getByText(/^Saturday night/).click();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await fits(page);
  await press(page, "Star");
  await fits(page);
  expect((await page.getByRole("slider", { name: "Moment" }).boundingBox())!.height).toBeGreaterThan(150);
  await press(page, "Name and notes");
  await fits(page);
  await press(page, "Done");
  await press(page, "Delete");
  await fits(page);
});

test("a saved session fits while another one records", async ({ page }) => {
  await store(page, [{ ...oldSession, notes: "Second tune ran away from us, and the fourth.\n".repeat(20) }], 1);
  await playBand(page, 117);
  await page.goto("./");
  await press(page, "Start");
  await press(page, "Sessions");
  await page.getByText("Barn dance").click();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await recordingIsSaid(page);
  await fits(page);
  expect((await page.getByRole("slider", { name: "Moment" }).boundingBox())!.height).toBeGreaterThan(150);
});

test("Settings and an empty list fit", async ({ page }) => {
  await page.goto("./");
  await suggestInstalling(page);
  await press(page, "Sessions");
  await expect(page.getByText("No sessions")).toBeVisible();
  await fits(page);

  await store(page, [oldSession]);
  await page.goto("./");
  await suggestInstalling(page);
  await press(page, "Sessions");
  await press(page, "Settings");
  await expect(page.getByRole("button", { name: "Delete unstarred" })).toBeVisible();
  await fits(page);
  await press(page, "Delete unstarred");
  await fits(page);
});

test("the advice on installing fits an iPhone", async ({ browser, baseURL }) => {
  const phone = await browser.newPage({
    baseURL,
    viewport: { width: 360, height: 600 },
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
  });
  await phone.addInitScript(() => localStorage.setItem("targetBpm", "120"));
  await phone.goto("./");
  await expect(phone.getByText(/Add to Home Screen$/)).toBeInViewport({ ratio: 1, timeout: 10_000 });
  await fits(phone);
  await press(phone, "Target 120");
  await fits(phone);
  await phone.close();
});
