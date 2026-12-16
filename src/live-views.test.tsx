// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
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
const silence = new Float32Array(SAMPLE_RATE);

let mic: ReturnType<typeof installFakeMicrophone>;
let secondsPlayed: number;

beforeEach(() => {
  vi.useFakeTimers();
  mic = installFakeMicrophone(SAMPLE_RATE);
  secondsPlayed = 0;
  render(<App />);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const button = (name: string) => screen.getByRole("button", { name });

async function press(name: string) {
  fireEvent.click(button(name));
  await act(() => vi.advanceTimersByTimeAsync(0));
}

async function hear(seconds: number, sound?: Float32Array) {
  for (let i = 0; i < seconds; i++) {
    const start = secondsPlayed++ * SAMPLE_RATE;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
      mic.play(sound ?? band.subarray(start, start + SAMPLE_RATE));
    });
  }
}

const isShown = (words: string) => screen.queryByText(words) !== null;
const strip = () => screen.queryByRole("img", { name: /^Paper strip/ });
const history = () => screen.queryByRole("img", { name: /^Tempo over the last 3 minutes/ });

it("switches between the number and the paper strip, keeping the keyboard's place", async () => {
  await press("Start");
  await hear(10);
  expect(strip()).toBeNull();

  await press("Show the paper strip");
  expect(strip()).toBeTruthy();
  expect(history()).toBeNull();
  expect(isShown("117")).toBe(true);
  expect(document.activeElement).toBe(button("Show the big number"));

  await press("Show the big number");
  expect(strip()).toBeNull();
  expect(history()).toBeTruthy();
  expect(document.activeElement).toBe(button("Show the paper strip"));
});

it("opens in the view used last", async () => {
  await press("Start");
  await press("Show the paper strip");
  await press("Stop");

  cleanup();
  render(<App />);
  await press("Start");
  expect(strip()).toBeTruthy();
  await press("Show the big number");

  cleanup();
  render(<App />);
  await press("Start");
  expect(history()).toBeTruthy();
});

it("says Listening, settling and steady on the paper strip too", async () => {
  await press("Start");
  await press("Show the paper strip");
  expect(isShown("Listening")).toBe(true);
  await hear(6);
  expect(isShown("117")).toBe(true);
  expect(isShown("Still settling")).toBe(true);
  await hear(4);
  expect(isShown("Steady")).toBe(true);
  await hear(10, silence);
  expect(isShown("Listening")).toBe(true);
  expect(isShown("117")).toBe(false);
});

it("marks a target set while the paper strip is showing", async () => {
  await press("Start");
  await press("Show the paper strip");
  await hear(10);
  expect(strip()!.getAttribute("aria-label")).not.toMatch(/target/);

  await press("Set a target");
  for (let i = 0; i < 3; i++) await press("Faster");
  await press("Done");
  await hear(1);
  expect(strip()!.getAttribute("aria-label")).toMatch(/target 120$/);
  expect(isShown("3 behind")).toBe(true);
});
