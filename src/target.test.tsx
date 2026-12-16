// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { saveSession } from "./services/db";
import { installFakeMicrophone } from "./test/fake-microphone";
import { boomChuck } from "../tests/support/synth";

vi.mock("./services/db", () => ({
  saveSession: vi.fn(async () => {}),
  getAllSessions: async () => [],
  getSessionsStorageBreakdown: async () => ({
    totalBytes: 0,
    sessionCount: 0,
    audioBytes: 0,
    audioCount: 0,
  }),
}));

const SAMPLE_RATE = 48000;
const band = boomChuck({ sampleRate: SAMPLE_RATE, seconds: 60, bpmAt: () => 117 });

let mic: ReturnType<typeof installFakeMicrophone>;
let secondsPlayed: number;

beforeEach(() => {
  vi.useFakeTimers();
  mic = installFakeMicrophone(SAMPLE_RATE);
  secondsPlayed = 0;
});

afterEach(() => {
  setHidden(false);
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.clear();
});

/** Opens the app as it is after `remembered` was the last target on this device. */
function openApp(remembered?: number | string) {
  cleanup();
  if (remembered !== undefined) localStorage.setItem("targetBpm", String(remembered));
  render(<App />);
}

async function press(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
  await act(() => vi.advanceTimersByTimeAsync(0));
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function tapAlong(...gaps: number[]) {
  await press("Tap along");
  for (const gap of gaps) {
    await wait(gap);
    await press("Tap along");
  }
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

const isShown = (words: string | RegExp) => screen.queryByText(words) !== null;
const isButton = (name: string) => screen.queryByRole("button", { name }) !== null;
const dial = () => screen.getByRole("slider", { name: "Target" });
const drift = () => screen.queryByText(/ahead|behind|on target/i)?.textContent ?? null;
const savedSession = () => vi.mocked(saveSession).mock.calls[0]![0];

/** Drags up or down the target by this many pixels. */
function drag(...heights: number[]) {
  fireEvent.pointerDown(dial(), { pointerId: 1, clientY: 400, button: 0 });
  for (const height of heights) fireEvent.pointerMove(dial(), { pointerId: 1, clientY: 400 - height });
  fireEvent.pointerUp(dial(), { pointerId: 1 });
}

it("sets a target by tapping along, and remembers it on the device", async () => {
  openApp();
  await press("Set a target");
  await press("Tap along");
  expect(isShown("Keep tapping")).toBe(true);
  await wait(600);
  await press("Tap along");
  await press("Done");
  expect(isButton("Target 100")).toBe(true);

  openApp();
  expect(isButton("Target 100")).toBe(true);
});

it("averages uneven taps, and starts again after a pause", async () => {
  openApp();
  await press("Set a target");
  await tapAlong(600, 600, 4000, 480, 520, 500);
  await press("Done");

  expect(isButton("Target 120")).toBe(true);
});

it("moves the target by one with plus and minus", async () => {
  openApp(120);
  await press("Target 120");
  await press("Faster");
  await press("Faster");
  await press("Slower");
  await press("Done");

  expect(isButton("Target 121")).toBe(true);
});

it("moves the target up and down with a drag, or with the arrow keys", async () => {
  openApp(120);
  await press("Target 120");
  drag(20, 90);
  expect(dial().textContent).toBe("130");
  drag(-45);
  expect(dial().textContent).toBe("125");

  fireEvent.keyDown(dial(), { key: "ArrowDown" });
  expect(dial().getAttribute("aria-valuenow")).toBe("124");
});

it("keeps the target from 30 to 300", async () => {
  openApp(299);
  await press("Target 299");
  await press("Faster");
  await press("Faster");
  expect(dial().textContent).toBe("300");
  drag(-5000);
  expect(dial().textContent).toBe("30");
  drag(5000);
  expect(dial().textContent).toBe("300");
  await tapAlong(2300);
  expect(dial().textContent).toBe("30");
});

it("has no target until you choose one", async () => {
  openApp();
  await press("Set a target");
  expect(isShown("No target")).toBe(true);
  drag(1);
  await press("Done");

  expect(isButton("Set a target")).toBe(true);
  expect(localStorage.getItem("targetBpm")).toBeNull();
});

it("clears the target, and forgets it on the device", async () => {
  openApp(90);
  await press("Target 90");
  await press("Clear");
  expect(isShown("No target")).toBe(true);
  await press("Done");
  expect(isButton("Set a target")).toBe(true);

  openApp();
  expect(isButton("Set a target")).toBe(true);
});

it.each(["9", "1000", "fast"])("ignores %s left on the device by an older version", (stored) => {
  openApp(stored);
  expect(isButton("Set a target")).toBe(true);
});

it.each([
  [114, "3 ahead"],
  [116, "On target"],
  [119, "2 behind"],
])("with a target of %i says %s, once the tempo is steady", async (target, words) => {
  openApp(target);
  await press("Start");
  await bandPlays(6);
  expect(isShown("Still settling")).toBe(true);
  expect(drift()).toBeNull();

  await bandPlays(4);
  expect(drift()).toBe(words);
});

it("changes and clears the target without interrupting the session", async () => {
  openApp();
  await press("Start");
  await bandPlays(10);
  expect(drift()).toBeNull();

  await press("Set a target");
  expect(dial().textContent).toBe("117");
  for (let i = 0; i < 3; i++) await press("Faster");
  await press("Done");
  await bandPlays(1);
  expect(isShown("117")).toBe(true);
  expect(drift()).toBe("3 behind");
  expect(isButton("Target 120")).toBe(true);
  expect(screen.getByRole("img", { name: "Tempo over the last 3 minutes, target 120" })).toBeTruthy();

  await press("Target 120");
  await tapAlong(600);
  await press("Done");
  await bandPlays(1);
  expect(isShown("Listening")).toBe(true);

  await press("Target 100");
  await press("Clear");
  await press("Done");
  await bandPlays(1);
  expect(isShown("117")).toBe(true);
  expect(isShown("Steady")).toBe(true);
  expect(drift()).toBeNull();

  await press("Stop");
  const { bpmTimeSeries, audioBlob, duration, targetBpm } = savedSession();
  expect(mic.getUserMedia).toHaveBeenCalledOnce();
  expect(audioBlob?.size).toBe(13);
  expect(duration).toBe(13_600);
  expect(targetBpm).toBeNull();
  expect(bpmTimeSeries.slice(-4).map((point) => point.targetBpm)).toEqual([null, 120, 100, null]);
});

it("uses a target set while waiting for the microphone", async () => {
  openApp();
  const prompt = await mic.holdPrompt();
  await press("Start");
  await press("Set a target");
  await tapAlong(500);
  await prompt.allow();
  await press("Done");
  await bandPlays(10);
  expect(drift()).toBe("3 behind");

  await press("Stop");
  expect(savedSession().targetBpm).toBe(120);
  expect(savedSession().bpmTimeSeries.every((point) => point.targetBpm === 120)).toBe(true);
});

it("keeps to the new target after the app has been in the background", async () => {
  openApp(117);
  await press("Start");
  await bandPlays(10);
  await press("Target 117");
  await tapAlong(600);
  await press("Done");
  setHidden(true);
  setHidden(false);
  await bandPlays(10);

  expect(isShown("Listening")).toBe(true);
});
