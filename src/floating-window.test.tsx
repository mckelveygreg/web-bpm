// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { installFakeMicrophone } from "./test/fake-microphone";
import { installFakePictureInPicture } from "./test/fake-picture-in-picture";
import { boomChuck } from "../tests/support/synth";

const SAMPLE_RATE = 48000;
const band = boomChuck({ sampleRate: SAMPLE_RATE, seconds: 60, bpmAt: () => 117 });

let mic: ReturnType<typeof installFakeMicrophone>;
let floating: ReturnType<typeof installFakePictureInPicture>;
let secondsPlayed: number;

beforeEach(async () => {
  vi.useFakeTimers();
  mic = installFakeMicrophone(SAMPLE_RATE);
  floating = installFakePictureInPicture();
  secondsPlayed = 0;
  localStorage.setItem("targetBpm", "120");
  render(<App />);
  await press("Start");
  await bandPlays(10);
});

afterEach(() => {
  setHidden(false);
  cleanup();
  floating.uninstall();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

async function press(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
  await act(() => vi.advanceTimersByTimeAsync(0));
}

async function bandPlays(seconds: number) {
  for (let i = 0; i < seconds; i++) {
    const start = secondsPlayed++ * SAMPLE_RATE;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
      mic.play(band.subarray(start, start + SAMPLE_RATE));
    });
  }
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
}

const openWindow = () => press("Float BPM");

it("keeps the tempo live in the floating window while the app is hidden", async () => {
  await openWindow();
  setHidden(true);
  await bandPlays(3);

  expect(floating.text()).toContain("117.0");
  expect(floating.text()).toContain("behind");
  expect(floating.drawings()).toBeGreaterThan(3);
});

it("says how far the band is from a target changed while the window is open", async () => {
  await openWindow();
  await press("Target 120");
  for (let i = 0; i < 6; i++) await press("Slower");
  expect(floating.text()).toContain("+3");
  expect(floating.text()).toContain("ahead");

  await press("Clear");
  expect(floating.text()).not.toContain("ahead");
});

it("still pauses listening when the app is hidden without a floating window", async () => {
  setHidden(true);
  expect(mic.isListening()).toBe(false);
  setHidden(false);
  expect(mic.isListening()).toBe(true);
});

it("pauses listening when the floating window is closed while the app is hidden", async () => {
  await openWindow();
  setHidden(true);
  expect(mic.isListening()).toBe(true);
  act(() => floating.close());

  expect(mic.isListening()).toBe(false);
});

it("says paused as the app is hidden, in case the browser allows nothing after that", async () => {
  await openWindow();
  setHidden(true);

  expect(floating.text()).toContain("Paused");
  expect(floating.text()).not.toContain("117.0");
});

it("says paused when the sound stops arriving in the background", async () => {
  await openWindow();
  setHidden(true);
  await bandPlays(3);
  await act(() => vi.advanceTimersByTimeAsync(5000));

  expect(floating.text()).toContain("Paused");
  expect(floating.text()).not.toContain("117.0");
});

it("shows the tempo again when you come back", async () => {
  await openWindow();
  setHidden(true);
  setHidden(false);
  await bandPlays(1);

  expect(floating.text()).toContain("117.0");
});

it("doesn't say paused when the session was stopped just as the app was hidden", async () => {
  await openWindow();
  fireEvent.click(screen.getByRole("button", { name: "Stop" }));
  setHidden(true);
  await act(() => vi.advanceTimersByTimeAsync(5000));

  expect(floating.text()).not.toContain("Paused");
});

it("says paused when the app is hidden while the window is still opening", async () => {
  fireEvent.click(screen.getByRole("button", { name: "Float BPM" }));
  setHidden(true);
  await act(() => vi.advanceTimersByTimeAsync(0));

  expect(floating.text()).toContain("Paused");
});
