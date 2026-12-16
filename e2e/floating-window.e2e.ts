/// <reference lib="dom" />
import { expect, test } from "@playwright/test";
import { playBand } from "./generated-band";

declare global {
  interface Window {
    floatingCanvas?: HTMLCanvasElement;
  }
}

test("the floating window opens and draws in its own type without a connection", async ({ page, context }) => {
  await playBand(page, 117);
  await page.addInitScript(() => {
    const captureStream = HTMLCanvasElement.prototype.captureStream;
    HTMLCanvasElement.prototype.captureStream = function (...args) {
      window.floatingCanvas = this;
      return captureStream.apply(this, args);
    };
  });
  await page.goto("./");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();

  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Float BPM" }).click();
  await expect(page.getByRole("button", { name: "Close window" })).toBeVisible();
  expect(await page.evaluate(() => document.pictureInPictureElement?.tagName)).toBe("VIDEO");

  const colours = () =>
    page.evaluate(() => {
      const canvas = window.floatingCanvas!;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      return new Set(new Uint32Array(data.buffer)).size;
    });
  await expect.poll(colours).toBeGreaterThan(1);
  expect(await page.evaluate(() => document.fonts.check('1em "League Gothic"'))).toBe(true);

  await page.getByRole("button", { name: "Close window" }).click();
  await expect(page.getByRole("button", { name: "Float BPM" })).toBeVisible();
});
