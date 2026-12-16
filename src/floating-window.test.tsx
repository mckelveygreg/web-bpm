// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  await startSession();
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

async function startSession() {
  render(<App />);
  await press("Start");
}

async function startAgainWithoutTarget() {
  cleanup();
  localStorage.clear();
  secondsPlayed = 0;
  await startSession();
}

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

  expect(floating.text()).toContain("117");
  expect(floating.text()).toContain("3 behind");
  expect(floating.drawings()).toBeGreaterThan(3);
});

it("says how far the band is from a target changed while the window is open", async () => {
  await openWindow();
  await press("Target 120");
  for (let i = 0; i < 6; i++) await press("Slower");
  expect(floating.text()).toContain("3 ahead");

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
  expect(floating.text()).not.toContain("117");
});

it("says paused when the sound stops arriving in the background", async () => {
  await openWindow();
  setHidden(true);
  await bandPlays(3);
  await act(() => vi.advanceTimersByTimeAsync(5000));

  expect(floating.text()).toContain("Paused");
  expect(floating.text()).not.toContain("117");
});

it("shows the tempo again when you come back", async () => {
  await openWindow();
  setHidden(true);
  setHidden(false);
  await bandPlays(1);

  expect(floating.text()).toContain("117");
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

describe.each(["play", "open"] as const)("while the window waits to %s", (step) => {
  it.each([
    ["you leave Live", () => press("Sessions")],
    ["the app closes", async () => cleanup()],
  ])("leaves none open when %s", async (_, leave) => {
    const opening = floating.hold(step);
    await openWindow();
    await leave();
    await opening.finish();
    expect(floating.isOpen()).toBe(false);
  });

  it("opens no frozen window over a newer one when you leave and come back", async () => {
    const opening = floating.hold(step);
    await openWindow();
    await press("Sessions");
    await press("Live · running");
    await openWindow();
    expect(floating.isOpen()).toBe(true);
    await opening.finish();

    // By the last step the browser has already closed the newer one to make room.
    expect(floating.isOpen()).toBe(step === "play");
    const words = step === "play" ? "Close window" : "Float BPM";
    expect(screen.getByRole("button", { name: words })).toBeTruthy();
  });

  it("opens one window when you press twice", async () => {
    const opening = floating.hold(step);
    await openWindow();
    await openWindow();
    await opening.finish();
    expect(floating.isOpen()).toBe(true);
    await press("Close window");
    expect(floating.isOpen()).toBe(false);
    expect(screen.getByRole("button", { name: "Float BPM" })).toBeTruthy();
  });

  it("can be tried again when it fails", async () => {
    const opening = floating.hold(step);
    await openWindow();
    await opening.fail();
    expect(floating.isOpen()).toBe(false);
    await openWindow();
    expect(floating.isOpen()).toBe(true);
    expect(screen.getByRole("button", { name: "Close window" })).toBeTruthy();
  });
});

it("shows a settling tempo as a guess, with no drift until it is steady", async () => {
  await press("Stop");
  secondsPlayed = 0;
  await press("Start");
  await openWindow();
  expect(floating.text()).toBe("Play Listening");

  while (floating.text() === "Play Listening") await bandPlays(1);
  expect(floating.text()).toMatch(/^\d+ Still settling$/);

  await bandPlays(10);
  expect(floating.text()).toBe("117 3 behind");
});

it("shows no drift without a target", async () => {
  await startAgainWithoutTarget();
  await bandPlays(15);
  await openWindow();

  expect(floating.text()).toBe("117 Steady");
});

it("says stopped once the session is over", async () => {
  await openWindow();
  await press("Stop");

  expect(floating.text()).toBe("Stopped");
});

it("isn't offered where the browser has no floating window", async () => {
  Object.defineProperty(document, "pictureInPictureEnabled", { configurable: true, value: false });
  await startAgainWithoutTarget();

  expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Float BPM" })).toBeNull();
});

it("writes nothing until its type has loaded", async () => {
  let finishLoading = () => {};
  const loading = new Promise<void>((resolve) => (finishLoading = resolve));
  Object.defineProperty(document, "fonts", { configurable: true, value: { load: () => loading } });
  try {
    await startAgainWithoutTarget();
    await openWindow();
    expect(floating.drawings()).toBeGreaterThan(0);
    expect(floating.text()).toBe("");

    await act(async () => finishLoading());
    expect(floating.text()).toBe("Play Listening");
  } finally {
    Reflect.deleteProperty(document, "fonts");
  }
});
