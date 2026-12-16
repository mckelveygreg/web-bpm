/// <reference lib="dom" />
import { expect, test } from "@playwright/test";
import { microphoneStates, playBand } from "./generated-band";

test("a session shows drift, survives other tabs, and saves", async ({ page }) => {
  await playBand(page, 117);
  await page.goto("./");
  await page.getByLabel("Target BPM").fill("120");
  await page.getByRole("button", { name: "Start Session" }).click();

  await expect(page.getByText("−3", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("behind", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Tuner" }).click();
  await page.getByRole("button", { name: "Sessions" }).click();
  await page.getByRole("button", { name: "Live · running" }).click();
  await expect(page.getByText("REC")).toBeVisible();
  expect(await microphoneStates(page)).toEqual(["live"]);

  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText(/^Session ".*" saved$/)).toBeVisible();
  expect(await microphoneStates(page)).toEqual(["ended"]);

  await page.getByRole("button", { name: "Sessions" }).click();
  await expect(page.getByText("117 BPM")).toBeVisible();
  await expect(page.getByText("Audio", { exact: true })).toBeVisible();
});

test("a session without a target saves and opens again", async ({ page }) => {
  await playBand(page, 92);
  await page.goto("./");
  await page.getByRole("button", { name: "Start Session" }).click();

  await expect(page.getByText(/^92\.\d$/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Locked")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText(/^Session ".*" saved$/)).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Sessions" }).click();
  await page.getByText("92 BPM").click();
  await expect(page.getByText("Avg 92 BPM")).toBeVisible();
  await expect(page.getByText(/Target/)).toBeHidden();
});

test("the app opens without a connection after the first visit", async ({ page, context }) => {
  await page.goto("./");
  await page.evaluate(() => navigator.serviceWorker.ready);

  await context.setOffline(true);
  await page.reload();

  await expect(page.getByRole("button", { name: "Start Session" })).toBeVisible();
});
