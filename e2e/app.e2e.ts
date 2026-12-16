/// <reference lib="dom" />
import { expect, test, type Locator, type Page } from "@playwright/test";
import { holdNote, microphoneStates, playBand } from "./generated-band";

/** Until then there are only guesses, which don't count towards a session's tempo. */
async function steadyTempoIsKept(page: Page) {
  const history = page.getByRole("img", { name: /^Tempo over/ });
  await expect(history.locator("path")).toHaveAttribute("d", /^M/, { timeout: 30_000 });
}

test("a session survives visits to the other screens, and saves", async ({ page }) => {
  await playBand(page, 117);
  await page.addInitScript(() => localStorage.setItem("targetBpm", "120"));
  await page.goto("./");
  await page.getByRole("button", { name: "Start" }).click();

  await expect(page.getByText(/^11[67]$/)).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "Tuner" }).click();
  await page.getByRole("button", { name: "Sessions" }).click();
  await page.getByRole("button", { name: "Live · running" }).click();
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  expect(await microphoneStates(page)).toEqual(["live"]);
  await steadyTempoIsKept(page);

  // The whole screen becomes Start, so an accidental double tap must not land on it.
  const stop = (await page.getByRole("button", { name: "Stop", exact: true }).boundingBox())!;
  await page.mouse.dblclick(stop.x + stop.width / 2, stop.y + stop.height / 2);
  await expect(page.getByText(/^Session saved, 0:\d\d$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  expect(await microphoneStates(page)).toEqual(["ended"]);

  await page.getByRole("button", { name: "Sessions" }).click();
  await expect(page.getByText("117 BPM")).toBeVisible();
  await expect(page.getByText("Audio", { exact: true })).toBeVisible();
});

test("a session without a target saves and opens again", async ({ page }) => {
  await playBand(page, 92);
  await page.goto("./");
  await page.getByRole("button", { name: "Start" }).click();

  await expect(page.getByText(/^9[12]$/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Steady")).toBeAttached({ timeout: 20_000 });
  await steadyTempoIsKept(page);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText(/^Session saved, 0:\d\d$/)).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Sessions" }).click();
  await page.getByText("92 BPM").click();
  await expect(page.getByText("92 BPM")).toBeVisible();
  await expect(page.getByRole("slider", { name: "Moment" })).toBeVisible();
  await expect(page.getByText(/Target/)).toBeHidden();
});

for (const size of [
  { width: 390, height: 844 },
  { width: 360, height: 600 },
]) {
  test(`the tempo fills a ${size.width} by ${size.height} screen, with Stop in reach`, async ({ page }) => {
    await page.setViewportSize(size);
    await playBand(page, 117);
    await page.goto("./");
    const start = page.getByRole("button", { name: "Start" });
    await start.click({ position: { x: 10, y: (await start.boundingBox())!.height - 10 } });

    const tempo = page.getByText(/^11[67]$/);
    await expect(tempo).toBeVisible({ timeout: 20_000 });
    await expect
      .poll(async () => (await tempo.boundingBox())!.width / size.width)
      .toBeGreaterThan(0.85);
    await expect(tempo).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width);
  });
}

test("tapping the history shows the paper strip, which fits, and is remembered", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await playBand(page, 117);
  await page.goto("./");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("Steady")).toBeAttached({ timeout: 30_000 });

  const tap = async (target: Locator) => {
    const box = (await target.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  const strip = page.getByRole("img", { name: /^Paper strip/ });
  const tempo = page.getByText(/^11[67]$/).first();
  await tap(page.getByRole("img", { name: /^Tempo over/ }));
  await expect(strip).toBeInViewport({ ratio: 1 });
  expect((await strip.boundingBox())!.height).toBeGreaterThan(200);
  await expect(tempo).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

  await page.reload();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(strip).toBeVisible();
  await tap(tempo);
  await expect(strip).toBeHidden();

  await page.keyboard.press("Enter");
  await expect(strip).toBeVisible();
});

test("the paper strip stays put when the first tempo arrives", async ({ page }) => {
  await playBand(page, 117);
  await page.addInitScript(() => localStorage.setItem("liveView", "paper"));
  await page.goto("./");
  const strip = page.getByRole("img", { name: /^Paper strip/ });
  for (const size of [
    { width: 390, height: 844 },
    { width: 360, height: 600 },
  ]) {
    await page.setViewportSize(size);
    await page.getByRole("button", { name: "Start" }).click();
    await expect(page.getByText("Listening")).toBeVisible();
    const { y } = (await strip.boundingBox())!;
    await expect(page.getByText(/^11[67]$/)).toBeVisible({ timeout: 20_000 });
    expect((await strip.boundingBox())!.y).toBeCloseTo(y, 0);
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    await expect(page.getByText(/^Session saved/)).toBeHidden({ timeout: 10_000 });
  }
});

test("a target set by dragging mid-session shows the drift, and is remembered", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await playBand(page, 117);
  await page.goto("./");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("Steady")).toBeAttached({ timeout: 30_000 });

  await page.getByRole("button", { name: "Set a target" }).click();
  for (const name of ["Done", "Slower", "Tap along", "Faster"]) {
    await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  }
  const dial = page.getByRole("slider", { name: "Target" });
  await expect(dial).toBeInViewport({ ratio: 1 });
  const box = (await dial.boundingBox())!;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, 200);
  await page.mouse.down();
  // Past the edge of the number, where only a captured pointer is still heard.
  await page.mouse.move(x, 110, { steps: 5 });
  await page.mouse.move(x, 2, { steps: 5 });
  await page.mouse.move(x, 200 - 9 * 5, { steps: 5 });
  await page.mouse.up();
  await expect(dial).toHaveText(/^12[12]$/);
  await expect(page.getByRole("button", { name: "Clear" })).toBeInViewport({ ratio: 1 });

  // A double tap on Done must not reach Stop.
  await page.getByRole("button", { name: "Done" }).dblclick();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText(/^[456] behind$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  expect(await microphoneStates(page)).toEqual(["live"]);

  await page.reload();
  await expect(page.getByRole("button", { name: /^Target 12[12]$/ })).toBeVisible();
});

test("the silent metronome pulses behind every screen it runs on, and its controls fit", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await playBand(page, 117);
  await page.addInitScript(() => localStorage.setItem("targetBpm", "120"));
  await page.goto("./");
  const corner = async () =>
    (await page.screenshot({ clip: { x: 0, y: 590, width: 4, height: 4 } })).toString("base64");
  const dark = await corner();

  await page.getByRole("button", { name: "Pulse" }).click();
  await expect.poll(corner).not.toBe(dark);
  await page.getByRole("button", { name: "Target 120" }).click();
  await page.getByRole("button", { name: "Clicks" }).click();
  for (const name of ["Done", "Pulse", "Clicks", "Clear", "Slower", "Tap along", "Faster"]) {
    await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  }
  const tops = await Promise.all(
    ["Done", "Pulse", "Clicks", "Clear"].map(
      async (name) => (await page.getByRole("button", { name }).boundingBox())!.y,
    ),
  );
  expect(new Set(tops).size).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(corner).toBe(dark);
  await expect(page.getByTestId("pulse-dot")).toBeInViewport({ ratio: 1 });
  await page.emulateMedia({ reducedMotion: "no-preference" });

  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  await expect.poll(corner).not.toBe(dark);
  await expect(page.getByText("3 behind")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("pulse-dot")).toBeHidden();
  expect(await corner()).toBe(dark);
});

for (const size of [
  { width: 390, height: 844 },
  { width: 360, height: 600 },
]) {
  test(`the tuner listens on opening and fits a ${size.width} by ${size.height} screen`, async ({ page }) => {
    await page.setViewportSize(size);
    await holdNote(page, 372.5); // F sharp, 12 cents sharp
    await page.goto("./");
    await page.getByRole("button", { name: "Tuner" }).click();

    await expect(page.getByText("12 cents sharp")).toBeInViewport({ ratio: 1 });
    for (const name of ["C", "B", "Flat", "Natural", "Sharp"]) {
      await expect(page.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width);

    await page.getByRole("button", { name: "Live" }).click();
    expect(await microphoneStates(page)).toEqual(["ended"]);
  });
}

test("the app installs with its own icon at every size, and its own colours", async ({ page }) => {
  await page.goto("./");
  const oxblood = "#560d1c";
  await expect(page.locator("meta[name=theme-color]")).toHaveAttribute("content", oxblood);
  const { icons, ...manifest } = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>("link[rel=manifest]")!;
    return (await fetch(link.href)).json();
  });
  expect(manifest).toMatchObject({
    start_url: "/web-bpm/",
    scope: "/web-bpm/",
    theme_color: oxblood,
    background_color: oxblood,
  });
  // Without one, it is the start URL. A new one would be a different app to the phones that have this.
  expect(manifest.id).toBeUndefined();
  expect(icons.map(({ purpose = "any", sizes }: Record<string, string>) => `${purpose} ${sizes}`)).toEqual([
    "any 192x192",
    "any 512x512",
    "maskable 512x512",
  ]);

  const drawn = await page.evaluate(async (icons: { src: string; sizes: string }[]) => {
    const linked = (rel: string) => document.querySelector<HTMLLinkElement>(`link[rel=${rel}]`)!.href;
    const files = [
      ...icons,
      { src: linked("apple-touch-icon"), sizes: "180x180" },
      { src: linked("icon"), sizes: "512x512" },
    ];
    return Promise.all(
      files.map(async ({ src, sizes }) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(image, 0, 0);
        return { isItsSize: `${canvas.width}x${canvas.height}` === sizes, corner: [...ctx.getImageData(0, 0, 1, 1).data] };
      }),
    );
  }, icons);
  expect(drawn).toEqual(Array(5).fill({ isItsSize: true, corner: [0x56, 0x0d, 0x1c, 255] }));
});

test("the app opens without a connection after the first visit", async ({ page, context }) => {
  await page.goto("./");
  await page.evaluate(() => navigator.serviceWorker.ready);

  await context.setOffline(true);
  await page.reload();

  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  const fonts = await page.evaluate(async () =>
    (await document.fonts.load('1em "League Gothic"')).map((font) => font.status),
  );
  expect(fonts).toEqual(["loaded"]);
});
