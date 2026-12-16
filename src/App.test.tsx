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
  localStorage.setItem("targetBpm", "120");
  render(<App />);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.clear();
});

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });

async function press(name: string | RegExp) {
  fireEvent.click(button(name));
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

it("saves the whole session after visits to every other tab", async () => {
  await press("Start Session");
  await bandPlays(15);
  await press("Sessions");
  await bandPlays(10);
  await press("Tuner");
  await bandPlays(10);
  await press(/^Live/);

  expect(screen.getByText("0:35")).toBeTruthy();
  expect(screen.getByText("REC")).toBeTruthy();

  await bandPlays(5);
  await press("Stop");

  expect(saveSession).toHaveBeenCalledOnce();
  const saved = vi.mocked(saveSession).mock.calls[0]![0];
  expect(saved.duration).toBe(40_000);
  expect(saved.audioBlob?.size).toBe(40);
  const times = saved.bpmTimeSeries.map((p) => p.timestamp);
  expect(times.at(-1)).toBe(40_000);
  expect(times.slice(1).every((t, i) => t - times[i]! === 1000)).toBe(true);
  expect(saved.bpmTimeSeries.at(-1)!.bpm).toBeCloseTo(117, 0);
});

it("starts without a target, settles, and saves the tempo with no target", async () => {
  fireEvent.change(screen.getByLabelText("Target BPM"), { target: { value: "" } });
  await press("Start Session");
  expect(screen.getByText("Listening")).toBeTruthy();

  await bandPlays(6);
  expect(screen.getByText("117.0")).toBeTruthy();
  expect(screen.getByText("Settling")).toBeTruthy();
  expect(screen.queryByText(/ahead|behind|on target/)).toBeNull();

  await bandPlays(4);
  expect(screen.getByText("117.0")).toBeTruthy();
  expect(screen.getByText("Locked")).toBeTruthy();

  await press("Stop");
  const saved = vi.mocked(saveSession).mock.calls[0]![0];
  expect(saved.targetBpm).toBeNull();
  expect(saved.bpmTimeSeries.at(-1)!.bpm).toBeCloseTo(117, 0);
});

it("says on the other tabs that a session is running", async () => {
  const runningNotice = () => screen.queryByRole("button", { name: "Live · running" });

  await press("Sessions");
  expect(runningNotice()).toBeNull();

  await press("Live");
  await press("Start Session");
  await press("Sessions");
  expect(runningNotice()).toBeTruthy();
  await press("Tuner");
  expect(runningNotice()).toBeTruthy();

  await press("Live · running");
  await press("Stop");
  await press("Sessions");
  expect(runningNotice()).toBeNull();
});

it("keeps the session's microphone on while the tuner starts and stops", async () => {
  await press("Start Session");
  await bandPlays(5);
  await press("Tuner");
  await press("Start Tuner");
  await bandPlays(1);
  await press("Stop");
  await bandPlays(5);
  await press(/^Live/);
  await press("Stop");

  const saved = vi.mocked(saveSession).mock.calls[0]![0];
  expect(saved.audioBlob?.size).toBe(11);
  expect(saved.bpmTimeSeries.at(-1)!.timestamp).toBe(11_000);
});

it("won't start a second session while the first waits for microphone permission", async () => {
  let allow = () => {};
  const stream = await mic.getUserMedia();
  mic.getUserMedia.mockReset().mockReturnValueOnce(
    new Promise((resolve) => {
      allow = () => resolve(stream);
    }),
  );

  await press("Start Session");
  await press("Sessions");
  await press("Live");
  expect(button("Start Session").disabled).toBe(true);

  await act(async () => allow());
  expect(button("Live · running")).toBeTruthy();
});

it("says so on another tab when a session fails to start", async () => {
  let deny = () => {};
  mic.getUserMedia.mockReturnValueOnce(
    new Promise((_, reject) => {
      deny = () => reject(new Error("Permission denied"));
    }),
  );

  await press("Start Session");
  await press("Sessions");
  await act(async () => deny());

  expect(screen.getByText("Permission denied")).toBeTruthy();
});

it("says so on another tab when a session fails to save", async () => {
  let fail = () => {};
  vi.mocked(saveSession).mockReturnValueOnce(
    new Promise((_, reject) => {
      fail = () => reject(new Error("Disk full"));
    }),
  );

  await press("Start Session");
  await press("Stop");
  await press("Sessions");
  await act(async () => fail());

  expect(screen.getByText("Failed to save session")).toBeTruthy();
});

it.each([
  ["you stop", () => press("Stop")],
  ["the app closes", async () => cleanup()],
])("lets the screen sleep when %s before the wake lock arrives", async (_, finish) => {
  const lock = { release: vi.fn(async () => {}) };
  let grant = (_lock: typeof lock) => {};
  const request = () => new Promise<typeof lock>((resolve) => (grant = resolve));
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { wakeLock: { request } }));
  await press("Start Session");

  await finish();
  await act(async () => grant(lock));

  expect(lock.release).toHaveBeenCalledOnce();
});
