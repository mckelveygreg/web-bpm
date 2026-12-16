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
  await press("Start");
  await bandPlays(15);
  await press("Sessions");
  await bandPlays(10);
  await press("Tuner");
  await bandPlays(10);
  await press(/^Live/);

  expect(screen.getByText("0:35")).toBeTruthy();
  expect(screen.getByText("Recording")).toBeTruthy();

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
  cleanup();
  localStorage.clear();
  render(<App />);
  await press("Start");
  expect(screen.getByText("Listening")).toBeTruthy();

  await bandPlays(6);
  expect(screen.getByText("117")).toBeTruthy();
  expect(screen.getByText("Still settling")).toBeTruthy();
  expect(screen.queryByText(/ahead|behind|on target/i)).toBeNull();

  await bandPlays(4);
  expect(screen.getByText("117")).toBeTruthy();
  expect(screen.getByText("Steady")).toBeTruthy();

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
  await press("Start");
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
  await press("Start");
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

  await press("Start");
  await press("Sessions");
  await press("Live");
  expect(button("Start").disabled).toBe(true);
  expect(screen.getByText("Waiting for the microphone")).toBeTruthy();

  await press("Sessions");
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

  await press("Start");
  await press("Sessions");
  await act(async () => deny());

  expect(screen.getByText("Permission denied")).toBeTruthy();
});

it("explains a refused microphone until you start again", async () => {
  const refused = Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
  mic.getUserMedia.mockRejectedValueOnce(refused);
  await press("Start");
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(screen.getByText(/^The microphone is blocked\. Allow it/)).toBeTruthy();

  await press("Start");
  expect(screen.queryByText(/microphone is blocked/)).toBeNull();
  expect(screen.getByText("Listening")).toBeTruthy();
});

it("says the session is saved, then clears the message", async () => {
  await press("Start");
  await bandPlays(5);
  await press("Stop");
  expect(screen.getByText("Session saved, 0:05")).toBeTruthy();

  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(screen.queryByText(/^Session saved/)).toBeNull();
});

it("goes back to Listening when the band stops", async () => {
  await press("Start");
  await bandPlays(10);
  expect(screen.getByText("Steady")).toBeTruthy();
  const silence = new Float32Array(SAMPLE_RATE);
  for (let i = 0; i < 10; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
      mic.play(silence);
    });
  }

  expect(screen.getByText("Listening")).toBeTruthy();
  expect(screen.queryByText("117")).toBeNull();
  expect(screen.getByRole("img", { name: "Tempo over the last 3 minutes" })).toBeTruthy();
});

it("keeps the install suggestion away while a session is running", async () => {
  fireEvent(window, new Event("beforeinstallprompt"));
  const suggestion = () => screen.queryByText("Install Web BPM for offline use");
  expect(suggestion()).toBeTruthy();

  await press("Start");
  expect(suggestion()).toBeNull();
  await press("Stop");
  expect(suggestion()).toBeTruthy();
});

it("says so on another tab when a session fails to save", async () => {
  let fail = () => {};
  vi.mocked(saveSession).mockReturnValueOnce(
    new Promise((_, reject) => {
      fail = () => reject(new Error("Disk full"));
    }),
  );

  await press("Start");
  await press("Stop");
  await press("Sessions");
  await act(async () => fail());

  expect(screen.getByText(/^Session not saved/)).toBeTruthy();
  await press("OK");
  expect(screen.queryByText(/^Session not saved/)).toBeNull();
});

it.each([
  ["you stop", () => press("Stop")],
  ["the app closes", async () => cleanup()],
])("lets the screen sleep when %s before the wake lock arrives", async (_, finish) => {
  const lock = { release: vi.fn(async () => {}) };
  let grant = (_lock: typeof lock) => {};
  const request = () => new Promise<typeof lock>((resolve) => (grant = resolve));
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { wakeLock: { request } }));
  await press("Start");

  await finish();
  await act(async () => grant(lock));

  expect(lock.release).toHaveBeenCalledOnce();
});
