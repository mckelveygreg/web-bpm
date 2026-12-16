// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { installFakeMicrophone } from "./test/fake-microphone";

vi.mock("./services/db", () => ({
  saveSession: async () => {},
  getAllSessions: async () => [],
  getSessionsSize: async () => 0,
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

it("asks for the tuner's microphone without speech processing", async () => {
  await press("Tuner");

  expect(mic.getUserMedia).toHaveBeenCalledWith({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
});

it("listens as soon as the tuner opens, and lets go of the microphone on leaving", async () => {
  await press("Tuner");
  const stream = await mic.getUserMedia.mock.results[0]!.value;

  expect(screen.getByText("Listening")).toBeTruthy();
  expect(stream.active).toBe(true);

  await press("Sessions");
  expect(stream.active).toBe(false);
});

it("leaves no microphone open when you leave the tuner during the permission prompt", async () => {
  const prompt = await mic.holdPrompt();
  await press("Tuner");
  expect(screen.getByText("Waiting for the microphone")).toBeTruthy();
  await press("Sessions");
  await prompt.allow();

  expect(prompt.stream.active).toBe(false);
});

it("leaves no microphone open when the app closes during the permission prompt", async () => {
  const prompt = await mic.holdPrompt();
  await press("Tuner");
  cleanup();
  await prompt.allow();

  expect(prompt.stream.active).toBe(false);
});

/** Holds a start at this step, once the microphone is allowed for the later ones. */
const holdStart = async (step: "prompt" | "resume" | "worklet") =>
  step === "prompt" ? (await mic.holdPrompt()).allow : mic.holdAudio(step).finish;

async function everythingIsClosed() {
  const streams = await Promise.all(mic.getUserMedia.mock.results.map((result) => result.value));
  expect(streams.some((stream) => stream.active)).toBe(false);
  expect(mic.openContexts()).toBe(0);
}

it.each(["prompt", "resume", "worklet"] as const)(
  "leaves nothing running when the app closes while a session waits for its %s",
  async (step) => {
    const request = vi.fn(async () => ({ released: false, release: async () => {} }));
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { wakeLock: { request } }));
    const letItSettle = await holdStart(step);
    await press("Start");
    expect(screen.getByText("Waiting for the microphone")).toBeTruthy();
    cleanup();
    await letItSettle();

    await everythingIsClosed();
    expect(request).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  },
);

// The tuner has no worklet to load.
it.each([
  ["you leave the tuner", () => press("Sessions")],
  ["the app closes", async () => cleanup()],
])("leaves nothing running when %s while the tuner's audio is still starting", async (_, leave) => {
  const audio = mic.holdAudio("resume");
  await press("Tuner");
  expect(screen.getByText("Waiting for the microphone")).toBeTruthy();
  const timers = vi.getTimerCount();
  await leave();
  await audio.finish();

  await everythingIsClosed();
  expect(vi.getTimerCount()).toBe(timers);
});

it("runs one tuner when you leave and come back while its audio is still starting", async () => {
  const audio = mic.holdAudio("resume");
  mic.holdNote(440);
  await press("Tuner");
  await press("Sessions");
  await press("Tuner");
  await audio.finish();
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(screen.getByText("In tune")).toBeTruthy();
  expect(mic.openContexts()).toBe(1);

  await press("Sessions");
  await everythingIsClosed();
});

it("shares a running session's microphone with the tuner, and closes it after both stop", async () => {
  await press("Start");
  await press("Tuner");
  expect(mic.getUserMedia).toHaveBeenCalledOnce();
  const stream = await mic.getUserMedia.mock.results[0]!.value;

  await press(/^Live/);
  expect(stream.active).toBe(true);

  await press("Stop");
  expect(stream.active).toBe(false);
});

it("keeps a running session's microphone when the tuner fails", async () => {
  await press("Start");
  const stream = await mic.getUserMedia.mock.results[0]!.value;
  vi.spyOn(AudioContext.prototype, "createAnalyser").mockImplementation(() => {
    throw new Error("Out of audio hardware");
  });
  await press("Tuner");
  expect(screen.getByText("Out of audio hardware")).toBeTruthy();

  await press("Sessions");
  expect(stream.active).toBe(true);
});

it("explains a refused microphone in the tuner, and lets you try again", async () => {
  const refused = Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
  mic.getUserMedia.mockRejectedValueOnce(refused);
  await press("Tuner");
  expect(screen.getByText(/^The microphone is blocked\. Allow it/)).toBeTruthy();

  await press("Try again");

  expect(screen.getByText("Listening")).toBeTruthy();
  expect(screen.queryByText(/microphone is blocked/)).toBeNull();
});

it("opens one microphone when Try again is tapped and left during the prompt", async () => {
  mic.getUserMedia.mockRejectedValueOnce(new Error("Permission denied"));
  await press("Tuner");
  const prompt = await mic.holdPrompt();
  await press("Try again");
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  await press("Sessions");
  await prompt.allow();

  expect(mic.getUserMedia).toHaveBeenCalledOnce();
  expect(prompt.stream.active).toBe(false);
});

it("lets you try again when the microphone is unplugged", async () => {
  await press("Tuner");
  const stream = await mic.getUserMedia.mock.results[0]!.value;
  stream.getTracks()[0]!.stop();
  await act(() => vi.advanceTimersByTimeAsync(200));
  expect(screen.getByText(/^The microphone stopped/)).toBeTruthy();

  await press("Try again");
  expect(screen.getByText("Listening")).toBeTruthy();
});

it("asks once when you leave and come back with the permission prompt still open", async () => {
  const prompt = await mic.holdPrompt();
  await press("Tuner");
  await press("Sessions");
  await press("Tuner");
  await prompt.allow();

  expect(mic.getUserMedia).toHaveBeenCalledOnce();
  expect(prompt.stream.active).toBe(true);
  expect(screen.getByText("Listening")).toBeTruthy();

  await press("Sessions");
  expect(prompt.stream.active).toBe(false);
});

it("leaves one microphone open at most after opening and leaving the tuner quickly", async () => {
  for (let i = 0; i < 4; i++) {
    fireEvent.click(screen.getByRole("button", { name: "Tuner" }));
    fireEvent.click(screen.getByRole("button", { name: "Sessions" }));
  }
  fireEvent.click(screen.getByRole("button", { name: "Tuner" }));
  await act(() => vi.advanceTimersByTimeAsync(0));

  const streams = await Promise.all(mic.getUserMedia.mock.results.map((result) => result.value));
  expect(streams.filter((stream) => stream.active)).toHaveLength(1);
  await press("Sessions");
  expect(streams.filter((stream) => stream.active)).toHaveLength(0);
});

it("still listens when the tuner reopens before its last audio has closed", async () => {
  vi.spyOn(AudioContext.prototype, "close").mockImplementation(
    () => new Promise((resolve) => setTimeout(resolve, 500)),
  );
  mic.holdNote(440);
  await press("Tuner");
  await press("Sessions");
  await press("Tuner");
  await act(() => vi.advanceTimersByTimeAsync(1000));

  expect(screen.getByText("In tune")).toBeTruthy();
});
