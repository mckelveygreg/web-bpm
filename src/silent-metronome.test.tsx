// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { installFakeMicrophone } from "./test/fake-microphone";
import { boomChuck } from "../tests/support/synth";

vi.mock("./services/db", () => ({
  saveSession: vi.fn(async () => {}),
  getAllSessions: async () => [],
  getSessionsSize: async () => 0,
}));

const SAMPLE_RATE = 48000;
const band = boomChuck({ sampleRate: SAMPLE_RATE, seconds: 60, bpmAt: () => 117 });

let mic: ReturnType<typeof installFakeMicrophone>;
let secondsPlayed: number;
let asksForLessMotion: boolean;

beforeEach(() => {
  vi.useFakeTimers();
  mic = installFakeMicrophone(SAMPLE_RATE);
  secondsPlayed = 0;
  asksForLessMotion = false;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query.includes("prefers-reduced-motion: reduce") && asksForLessMotion;
    },
    addEventListener() {},
    removeEventListener() {},
  }));
});

afterEach(() => {
  setHidden(false);
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.clear();
});

function openApp(remembered?: number) {
  if (remembered !== undefined) localStorage.setItem("targetBpm", String(remembered));
  render(<App />);
}

async function press(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
  await act(() => vi.advanceTimersByTimeAsync(0));
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function tapAlongAt(bpm: number) {
  // A pause, so that earlier taps don't count.
  await wait(3100);
  await press("Tap along");
  await wait(60_000 / bpm);
  await press("Tap along");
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

const isButton = (name: string) => screen.queryByRole("button", { name }) !== null;
const isPulsing = () => screen.queryByTestId("pulse-dot") !== null;

const brightness = (id: string) => Number(screen.queryByTestId(id)?.style.opacity ?? 0);
const screenIsLit = () => brightness("pulse-screen") > 0.4;
const dotIsLit = () => brightness("pulse-dot") > 0.6;

/** When each flash begins, in ms from now, while `during` runs or for this long. One already lit isn't counted. */
async function flashes(isLit: () => boolean, during: number | (() => Promise<void>)) {
  const start = performance.now();
  const began: number[] = [];
  let wasLit = isLit();
  const watch = setInterval(() => {
    const lit = isLit();
    if (lit && !wasLit) began.push(performance.now() - start);
    wasLit = lit;
  }, 1);
  await (typeof during === "number" ? wait(during) : during());
  clearInterval(watch);
  return began;
}

/** The most flashes in any one second. A frame of slack, because screens draw in frames. */
function mostInASecond(times: number[]) {
  return Math.max(0, ...times.map((from) => times.filter((t) => t >= from && t < from + 980).length));
}

it("pulses the whole screen on every beat, and fades in between", async () => {
  openApp(120);
  await press("Pulse");
  expect(screenIsLit()).toBe(true);
  expect(dotIsLit()).toBe(true);
  await wait(250);
  expect(screenIsLit()).toBe(false);
  expect(dotIsLit()).toBe(false);

  const beats = await flashes(screenIsLit, 10_000);
  expect(beats).toHaveLength(20);
  expect(beats[0]).toBeLessThan(270);
  expect(beats.at(-1)! - beats[0]!).toBeGreaterThan(9480);
  expect(beats.at(-1)! - beats[0]!).toBeLessThan(9520);
});

it("stops at a press, and flashes on the first beat after a restart", async () => {
  openApp(120);
  await press("Pulse");
  await wait(450);
  await press("Pulse");
  expect(isPulsing()).toBe(false);
  expect(await flashes(screenIsLit, 2000)).toEqual([]);

  await press("Pulse");
  expect(screenIsLit()).toBe(true);
  expect(dotIsLit()).toBe(true);
});

it("needs a target", async () => {
  openApp();
  expect(isButton("Pulse")).toBe(false);
  await press("Set a target");
  expect(isButton("Pulse")).toBe(false);

  await press("Faster");
  await press("Pulse");
  await press("Done");
  expect(isPulsing()).toBe(true);
});

it("stops when the target is cleared, and stays stopped for the next one", async () => {
  openApp(120);
  await press("Pulse");
  await press("Target 120");
  await press("Clear");
  expect(isPulsing()).toBe(false);

  await press("Faster");
  expect(isPulsing()).toBe(false);
  await press("Pulse");
  expect(isPulsing()).toBe(true);
});

it("follows a new target without a jump", async () => {
  openApp(120);
  await press("Target 120");
  await press("Pulse");
  await wait(250);
  for (let i = 0; i < 6; i++) fireEvent.keyDown(screen.getByRole("slider"), { key: "PageDown" });

  // Half a beat was left at 120, so half a beat is left at 60.
  const beats = await flashes(dotIsLit, 3000);
  expect(beats.map((ms) => Math.round(ms / 100) / 10)).toEqual([0.5, 1.5, 2.5]);
});

it.each(["Sessions", "Tuner"])("stops for good on leaving for %s", async (name) => {
  openApp(120);
  await press("Pulse");
  await press(name);
  expect(isPulsing()).toBe(false);
  await press("Live");
  expect(isPulsing()).toBe(false);
});

it("stops for good when the app is hidden", async () => {
  openApp(120);
  await press("Pulse");
  setHidden(true);
  setHidden(false);
  expect(isPulsing()).toBe(false);
});

it("pulses the whole screen at 180 BPM, and only the dot above it", async () => {
  openApp(180);
  await press("Pulse");
  const atLimit = await flashes(screenIsLit, 10_000);
  expect(atLimit.length).toBeGreaterThanOrEqual(29);
  expect(mostInASecond(atLimit)).toBe(3);

  await press("Target 180");
  await press("Faster");
  await wait(20);
  expect(brightness("pulse-screen")).toBe(0);
  expect(await flashes(screenIsLit, 3000)).toEqual([]);
  expect((await flashes(dotIsLit, 3000)).length).toBeGreaterThanOrEqual(9);

  await press("Slower");
  expect((await flashes(screenIsLit, 3000)).length).toBeGreaterThanOrEqual(8);
});

it("flashes only the dot from the moment the device asks for less motion", async () => {
  openApp(120);
  await press("Pulse");
  await wait(20);
  expect(screenIsLit()).toBe(true);

  asksForLessMotion = true;
  await wait(20);
  expect(brightness("pulse-screen")).toBe(0);
  await wait(200);
  expect(await flashes(screenIsLit, 3000)).toEqual([]);
  expect(await flashes(dotIsLit, 3000)).toHaveLength(6);

  asksForLessMotion = false;
  expect(await flashes(screenIsLit, 3000)).toHaveLength(6);
});

it("never flashes the whole screen more than 3 times a second, whatever you press", async () => {
  openApp(180);
  await press("Target 180");
  await press("Pulse");

  const restarting = await flashes(screenIsLit, async () => {
    for (let i = 0; i < 60; i++) {
      await press("Pulse");
      await wait(37);
    }
  });
  expect(mostInASecond(restarting)).toBeLessThanOrEqual(3);

  if (!isPulsing()) await press("Pulse");
  const crossingTheLimit = await flashes(screenIsLit, async () => {
    for (let i = 0; i < 60; i++) {
      await press(i % 2 ? "Slower" : "Faster");
      await wait(41);
    }
  });
  expect(mostInASecond(crossingTheLimit)).toBeLessThanOrEqual(3);

  const sweeping = await flashes(screenIsLit, async () => {
    for (let i = 0; i < 80; i++) {
      fireEvent.keyDown(screen.getByRole("slider"), { key: i % 20 < 10 ? "PageUp" : "PageDown" });
      await wait(53);
    }
  });
  expect(mostInASecond(sweeping)).toBeLessThanOrEqual(3);
});

it("never brightens between beats when the tempo changes", async () => {
  openApp(180);
  await press("Target 180");
  await press("Pulse");
  await wait(160);
  const faded = brightness("pulse-screen");
  for (let i = 0; i < 15; i++) fireEvent.keyDown(screen.getByRole("slider"), { key: "PageDown" });
  await wait(20);

  expect(brightness("pulse-screen")).toBeLessThanOrEqual(faded);
});

it("carries on through the count-off, and stops at the first steady tempo", async () => {
  openApp(120);
  await press("Pulse");
  await press("Start");
  await bandPlays(6);
  expect(screen.queryByText("Still settling")).toBeTruthy();
  expect(isPulsing()).toBe(true);
  expect(await flashes(screenIsLit, 900)).not.toEqual([]);

  await bandPlays(4);
  expect(screen.queryByText("3 behind")).toBeTruthy();
  expect(isPulsing()).toBe(false);

  await press("Stop");
  await wait(2000);
  expect(isPulsing()).toBe(false);
});

it("can be started during a session for the next tune, and stops when that one is steady", async () => {
  openApp(117);
  await press("Start");
  await bandPlays(10);
  expect(screen.queryByText("Steady")).toBeTruthy();

  await press("Target 117");
  await tapAlongAt(100);
  await press("Pulse");
  await bandPlays(2);
  expect(isPulsing()).toBe(true);
  await tapAlongAt(120);
  await press("Done");
  await bandPlays(10);
  expect(screen.queryByText("3 behind")).toBeTruthy();
  expect(isPulsing()).toBe(false);
});

it("makes no sound unless clicks are turned on", async () => {
  openApp(120);
  expect(isButton("Clicks")).toBe(false);
  await press("Pulse");
  await wait(3000);
  expect(mic.soundsPlayed()).toBe(0);

  await press("Clicks");
  await wait(250);
  let seen: number[] = [];
  const heard = await flashes(mic.isSounding, async () => {
    seen = await flashes(dotIsLit, 3000);
  });
  expect(heard).toHaveLength(6);
  heard.forEach((ms, i) => expect(Math.abs(ms - seen[i]!)).toBeLessThan(20));
});

it("stays silent while the speaker warms up, then clicks once a beat", async () => {
  openApp(120);
  await press("Pulse");
  const speaker = mic.holdWarmUp();
  await press("Clicks");
  await wait(2250);
  await speaker.finish();
  expect(mic.soundsPlayed()).toBe(0);

  expect(await flashes(mic.isSounding, 3000)).toHaveLength(6);
  expect(mic.soundsPlayed()).toBe(6);
});

it.each([
  ["clicks are turned off", "Clicks"],
  ["the pulse is stopped", "Pulse"],
  ["the target is cleared", "Clear"],
  ["the screen is left", "Sessions"],
  ["the app closes", null],
])("never clicks when %s while the speaker warms up", async (_when, name) => {
  openApp(120);
  await press("Target 120");
  await press("Pulse");
  const speaker = mic.holdWarmUp();
  await press("Clicks");
  await wait(700);
  if (name) await press(name);
  else cleanup();
  await speaker.finish();
  await wait(3000);

  expect(mic.soundsPlayed()).toBe(0);
  expect(mic.openContexts()).toBe(0);
});

it("clicks once a beat when clicks are stopped and started while the speaker warms up", async () => {
  openApp(120);
  await press("Pulse");
  const speaker = mic.holdWarmUp();
  await press("Clicks");
  await wait(700);
  await press("Clicks");
  await press("Clicks");
  await wait(550);
  await speaker.finish();

  expect(await flashes(mic.isSounding, 3000)).toHaveLength(6);
  expect(mic.soundsPlayed()).toBe(6);
  expect(mic.openContexts()).toBe(1);
});

it("follows a new target with its clicks", async () => {
  openApp(120);
  await press("Target 120");
  await press("Pulse");
  await press("Clicks");
  await wait(1000);
  await tapAlongAt(200);
  const before = mic.soundsPlayed();
  await wait(3000);

  expect(mic.soundsPlayed() - before).toBe(10);
});

it.each([
  ["clicks are turned off", "Clicks"],
  ["the pulse is stopped", "Pulse"],
  ["the target is cleared", "Clear"],
  ["the screen is left", "Sessions"],
])("falls silent when %s, and stays silent when the pulse starts again", async (_when, name) => {
  openApp(120);
  await press("Target 120");
  await press("Pulse");
  await press("Clicks");
  // Stops with the next click already lined up.
  await wait(1450);
  const before = mic.soundsPlayed();
  expect(before).toBe(2);

  await press(name);
  expect(mic.isSounding()).toBe(false);
  await wait(3000);
  expect(mic.soundsPlayed()).toBe(before);

  if (name === "Sessions") await press("Live");
  if (name === "Clear") await press("Faster");
  if (!isPulsing()) await press("Pulse");
  await wait(3000);
  expect(mic.soundsPlayed()).toBe(before);
});

it("silences the clicks from the press on Start, and for good", async () => {
  openApp(120);
  await press("Pulse");
  await press("Clicks");
  await wait(1010);
  expect(mic.isSounding()).toBe(true);
  const before = mic.soundsPlayed();

  const prompt = await mic.holdPrompt();
  await press("Start");
  expect(mic.isSounding()).toBe(false);
  await wait(3000);
  expect(isPulsing()).toBe(true);
  expect(isButton("Clicks")).toBe(false);

  await prompt.allow();
  await bandPlays(2);
  await press("Target 120");
  expect(isButton("Clicks")).toBe(false);
  await press("Done");
  await press("Stop");
  await wait(3000);
  expect(isPulsing()).toBe(true);
  expect(mic.soundsPlayed()).toBe(before);
});

it("stays silent after the microphone is refused", async () => {
  openApp(120);
  await press("Pulse");
  await press("Clicks");
  await wait(1010);
  const before = mic.soundsPlayed();
  mic.getUserMedia.mockRejectedValueOnce(new DOMException("", "NotAllowedError"));
  await press("Start");
  await wait(3000);

  expect(isPulsing()).toBe(true);
  expect(mic.soundsPlayed()).toBe(before);
});
