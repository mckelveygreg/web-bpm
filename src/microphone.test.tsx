// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { installFakeMicrophone } from "./test/fake-microphone";

vi.mock("./services/db", () => ({
  saveSession: async () => {},
  getAllSessions: async () => [],
  getSessionsStorageBreakdown: async () => ({
    totalBytes: 0,
    sessionCount: 0,
    audioBytes: 0,
    audioCount: 0,
  }),
}));

let mic: ReturnType<typeof installFakeMicrophone>;

beforeEach(() => {
  vi.useFakeTimers();
  mic = installFakeMicrophone(48000);
  localStorage.setItem("targetBpm", "120");
  render(<App />);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

async function press(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
  await act(() => vi.advanceTimersByTimeAsync(0));
}

/** Holds the permission prompt open until the returned function answers it. */
async function holdPrompt() {
  const stream = await mic.getUserMedia();
  mic.getUserMedia.mockClear();
  let allow = () => {};
  mic.getUserMedia.mockReturnValueOnce(
    new Promise((resolve) => {
      allow = () => resolve(stream);
    }),
  );
  return { stream, allow: () => act(async () => allow()) };
}

it("asks for the tuner's microphone without speech processing", async () => {
  await press("Tuner");
  await press("Start Tuner");

  expect(mic.getUserMedia).toHaveBeenCalledWith({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
});

it("leaves no microphone open when you leave the tuner during the permission prompt", async () => {
  const prompt = await holdPrompt();
  await press("Tuner");
  await press("Start Tuner");
  await press("Sessions");
  await prompt.allow();

  expect(prompt.stream.active).toBe(false);
});

it("opens one microphone when Start Tuner is tapped twice", async () => {
  const prompt = await holdPrompt();
  await press("Tuner");
  await press("Start Tuner");
  await press("Start Tuner");
  await prompt.allow();

  expect(mic.getUserMedia).toHaveBeenCalledOnce();
  await press("Stop");
  expect(prompt.stream.active).toBe(false);
});

it("shares a running session's microphone with the tuner, and closes it after both stop", async () => {
  await press("Start Session");
  await press("Tuner");
  await press("Start Tuner");
  expect(mic.getUserMedia).toHaveBeenCalledOnce();
  const stream = await mic.getUserMedia.mock.results[0]!.value;

  await press("Stop");
  expect(stream.active).toBe(true);

  await press(/^Live/);
  await press("Stop");
  expect(stream.active).toBe(false);
});

it("lets you try again after refusing the microphone", async () => {
  mic.getUserMedia.mockRejectedValueOnce(new Error("Permission denied"));
  await press("Tuner");
  await press("Start Tuner");
  await press("Start Tuner");

  expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
});

it("asks once when you leave and come back with the permission prompt still open", async () => {
  const prompt = await holdPrompt();
  await press("Tuner");
  await press("Start Tuner");
  await press("Sessions");
  await press("Tuner");
  await press("Start Tuner");
  await prompt.allow();

  expect(mic.getUserMedia).toHaveBeenCalledOnce();
  expect(prompt.stream.active).toBe(true);
  expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
});

it("still shows Stop when the tuner restarts before its last stop has finished", async () => {
  vi.spyOn(AudioContext.prototype, "close").mockImplementation(
    () => new Promise((resolve) => setTimeout(resolve, 500)),
  );
  await press("Tuner");
  await press("Start Tuner");
  await press("Stop");
  await press("Start Tuner");
  await act(() => vi.advanceTimersByTimeAsync(1000));

  expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
});
