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
  getSessionsSize: async () => 0,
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
  setHidden(false);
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

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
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

it("says on every screen that audio is recording, for as long as it is", async () => {
  const isRecording = () => screen.queryAllByText("Recording").length === 1;
  const screens = ["Sessions", "Settings", "Tuner", "Live · running"];
  await press("Start");
  for (const name of screens) {
    await press(name);
    expect(isRecording()).toBe(true);
  }
  await press("Stop");
  await press("Sessions");
  expect(isRecording()).toBe(false);

  localStorage.setItem("recordAudio", "off");
  await press("Live");
  await press("Start");
  for (const name of screens) {
    await press(name);
    expect(isRecording()).toBe(false);
  }
});

it("keeps the session's microphone on while the tuner opens and closes", async () => {
  await press("Start");
  await bandPlays(5);
  await press("Tuner");
  await bandPlays(1);
  await press("Sessions");
  await bandPlays(5);
  await press(/^Live/);
  await press("Stop");

  const saved = vi.mocked(saveSession).mock.calls[0]![0];
  expect(saved.audioBlob?.size).toBe(11);
  expect(saved.bpmTimeSeries.at(-1)!.timestamp).toBe(11_000);
});

it("won't start a second session while the first waits for microphone permission", async () => {
  const prompt = await mic.holdPrompt();

  await press("Start");
  await press("Sessions");
  await press("Live");
  expect(button("Start").disabled).toBe(true);
  expect(screen.getByText("Waiting for the microphone")).toBeTruthy();

  await press("Sessions");
  await prompt.allow();
  expect(button("Live · running")).toBeTruthy();
});

it("leaves the wait for microphone permission out of the session's length", async () => {
  const prompt = await mic.holdPrompt();
  await press("Start");
  await act(() => vi.advanceTimersByTimeAsync(20_000));
  await prompt.allow();
  const heardFrom = Date.now();
  expect(screen.getByText("0:00")).toBeTruthy();

  await bandPlays(5);
  expect(screen.getByText("0:05")).toBeTruthy();
  await press("Stop");
  expect(screen.getByText("Session saved, 0:05")).toBeTruthy();
  const saved = vi.mocked(saveSession).mock.calls[0]![0];
  expect(saved.duration).toBe(5000);
  expect(saved.createdAt.getTime()).toBe(heardFrom);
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
  expect(screen.getByRole("img", { name: /^Tempo over the last 3 minutes/ })).toBeTruthy();
});

it("keeps the install suggestion away while a session is running", async () => {
  fireEvent(window, new Event("beforeinstallprompt"));
  const suggestion = () => screen.queryByText("Install Web BPM for offline use");
  expect(suggestion()).toBeTruthy();

  const prompt = await mic.holdPrompt();
  await press("Start");
  expect(suggestion()).toBeNull();
  await prompt.allow();
  expect(suggestion()).toBeNull();
  await press("Sessions");
  expect(suggestion()).toBeNull();
  await press(/^Live/);
  await press("Stop");
  expect(suggestion()).toBeTruthy();
});

it("installs from the suggestion, or puts it away", async () => {
  const install = vi.fn(async () => {});
  const offer = () => fireEvent(window, Object.assign(new Event("beforeinstallprompt"), { prompt: install }));
  const suggestion = () => screen.queryByText("Install Web BPM for offline use");

  offer();
  await press("Not now");
  expect(suggestion()).toBeNull();
  expect(install).not.toHaveBeenCalled();

  offer();
  await press("Install");
  expect(install).toHaveBeenCalledOnce();
  expect(suggestion()).toBeNull();
});

it("tells iPhones how to install, until that is put away or the app is installed", async () => {
  const visit = async (isInstalled: boolean) => {
    cleanup();
    const phone = Object.create(navigator, {
      userAgent: { value: "iPhone" },
      standalone: { value: isInstalled },
    });
    vi.stubGlobal("navigator", phone);
    render(<App />);
    await act(() => vi.advanceTimersByTimeAsync(6000));
  };
  const advice = () => screen.queryByText(/Add to Home Screen/);

  await visit(true);
  expect(advice()).toBeNull();
  await visit(false);
  expect(advice()).toBeTruthy();
  await press("OK");
  expect(advice()).toBeNull();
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

const fakeLock = () => ({ released: false, release: vi.fn(async () => {}) });

function stubWakeLock(request: () => Promise<ReturnType<typeof fakeLock>>) {
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { wakeLock: { request } }));
}

/** Holds the first wake lock request until `grant`; later ones get `next`. */
function holdWakeLock(next = fakeLock()) {
  let resolveFirst = (_lock: typeof next) => {};
  const first = new Promise<typeof next>((resolve) => (resolveFirst = resolve));
  stubWakeLock(vi.fn(async () => next).mockReturnValueOnce(first));
  return { grant: (lock: typeof next) => act(async () => resolveFirst(lock)) };
}

it.each([
  ["you stop", () => press("Stop")],
  ["the app closes", async () => cleanup()],
])("lets the screen sleep when %s before the wake lock arrives", async (_, finish) => {
  const lock = fakeLock();
  const { grant } = holdWakeLock();
  await press("Start");

  await finish();
  await grant(lock);

  expect(lock.release).toHaveBeenCalledOnce();
});

/** Holds the next audio context to close in the middle of closing until `finish`. */
function holdClose() {
  let finish = () => {};
  const close = vi.spyOn(AudioContext.prototype, "close").mockReturnValueOnce(
    new Promise((resolve) => (finish = resolve)),
  );
  return {
    finish: () => act(async () => finish()),
    /** The closing context reports a change of state, such as a late resume. */
    changeState() {
      const ctx = close.mock.contexts[0] as AudioContext;
      ctx.onstatechange?.(new Event("statechange"));
    },
  };
}

it("saves a stopped session as it was when another starts before its audio closes", async () => {
  const closing = holdClose();
  const firstStartedAt = new Date();
  await press("Start");
  await bandPlays(5);
  await press("Stop");

  await press("Target 120");
  for (let i = 0; i < 30; i++) await press("Slower");
  await press("Done");
  const secondStartedAt = new Date();
  await press("Start");
  await bandPlays(8);
  await closing.finish();
  await press("Stop");

  const [first, second] = vi.mocked(saveSession).mock.calls.map(([session]) => session);
  expect(first).toMatchObject({
    createdAt: firstStartedAt,
    duration: 5000,
    targetBpm: 120,
  });
  expect(first!.bpmTimeSeries.at(-1)!.timestamp).toBe(5000);
  expect(second).toMatchObject({
    createdAt: secondStartedAt,
    duration: 8000,
    targetBpm: 90,
  });
  expect(second!.bpmTimeSeries.at(-1)!.timestamp).toBe(8000);
  expect(second!.id).not.toBe(first!.id);
});

it("keeps the new session's wake lock when the old session's audio closes", async () => {
  const [first, second] = [fakeLock(), fakeLock()];
  stubWakeLock(vi.fn(async () => second).mockResolvedValueOnce(first));
  const closing = holdClose();
  await press("Start");
  await press("Stop");
  expect(first.release).toHaveBeenCalledOnce();

  await press("Start");
  await closing.finish();
  expect(second.release).not.toHaveBeenCalled();

  await press("Stop");
  expect(second.release).toHaveBeenCalledOnce();
});

it("lets the screen sleep after the new session when the old wake lock was slow to release", async () => {
  const [first, second] = [fakeLock(), fakeLock()];
  let released = () => {};
  first.release.mockReturnValueOnce(new Promise((resolve) => (released = resolve)));
  stubWakeLock(vi.fn(async () => second).mockResolvedValueOnce(first));
  await press("Start");
  await press("Stop");
  await press("Start");
  await act(async () => released());

  await press("Stop");
  expect(second.release).toHaveBeenCalledOnce();
});

it("keeps only the new session's wake lock when the old request is granted late", async () => {
  const [first, second] = [fakeLock(), fakeLock()];
  const { grant } = holdWakeLock(second);
  await press("Start");
  await press("Stop");
  await press("Start");
  await grant(first);

  expect(first.release).toHaveBeenCalledOnce();
  expect(second.release).not.toHaveBeenCalled();

  await press("Stop");
  expect(second.release).toHaveBeenCalledOnce();
});

/** Every wake lock request waits for its own `grant`. */
function holdWakeLocks() {
  const requests: { lock: ReturnType<typeof fakeLock>; grant: () => Promise<void> }[] = [];
  stubWakeLock(() => {
    const lock = fakeLock();
    return new Promise((resolve) => {
      requests.push({ lock, grant: () => act(async () => resolve(lock)) });
    });
  });
  return requests;
}

/** The browser releases the lock by itself whenever the app is hidden. */
function leaveAndComeBack(lock: ReturnType<typeof fakeLock>) {
  lock.released = true;
  setHidden(true);
  setHidden(false);
}

it("keeps the screen on again after a visit to another app, until the session stops", async () => {
  const requests = holdWakeLocks();
  await press("Start");
  await requests[0]!.grant();
  leaveAndComeBack(requests[0]!.lock);
  expect(requests).toHaveLength(2);
  await requests[1]!.grant();
  expect(requests[1]!.lock.release).not.toHaveBeenCalled();

  await press("Stop");
  expect(requests[1]!.lock.release).toHaveBeenCalledOnce();
  leaveAndComeBack(requests[1]!.lock);
  expect(requests).toHaveLength(2);
});

it("holds one wake lock when you leave and come back before the first is granted", async () => {
  const requests = holdWakeLocks();
  await press("Start");
  setHidden(true);
  setHidden(false);
  for (const request of requests) await request.grant();
  const held = requests.filter(({ lock }) => lock.release.mock.calls.length === 0);
  expect(held).toHaveLength(1);

  await press("Stop");
  for (const { lock } of requests) expect(lock.release).toHaveBeenCalledOnce();
});

it.each([
  ["you stop", () => press("Stop")],
  ["the app closes", async () => cleanup()],
])("lets the screen sleep when %s before a wake lock asked for again arrives", async (_, finish) => {
  const requests = holdWakeLocks();
  await press("Start");
  await requests[0]!.grant();
  leaveAndComeBack(requests[0]!.lock);

  await finish();
  await requests[1]!.grant();
  expect(requests[1]!.lock.release).toHaveBeenCalledOnce();
});

it("leaves the new session's wake lock alone when one asked for again arrives late", async () => {
  const requests = holdWakeLocks();
  await press("Start");
  await requests[0]!.grant();
  leaveAndComeBack(requests[0]!.lock);
  await press("Stop");
  await press("Start");
  await requests[2]!.grant();
  await requests[1]!.grant();

  expect(requests[1]!.lock.release).toHaveBeenCalledOnce();
  expect(requests[2]!.lock.release).not.toHaveBeenCalled();
  await press("Stop");
  expect(requests[2]!.lock.release).toHaveBeenCalledOnce();
});

it("forgets the tempo from before a spell in the background, until it hears the band again", async () => {
  await press("Start");
  await bandPlays(10);
  expect(screen.getByText("Steady")).toBeTruthy();

  // The browser can take a while to bring the audio back.
  const audio = mic.holdAudio("resume");
  setHidden(true);
  setHidden(false);
  expect(screen.getByText("Listening")).toBeTruthy();
  expect(screen.queryByText("117")).toBeNull();

  await audio.finish();
  for (let i = 0; i < 7; i++) {
    await bandPlays(1);
    expect(screen.queryByText("Steady")).toBeNull();
  }
  expect(screen.getByText("Still settling")).toBeTruthy();
  await bandPlays(2);
  expect(screen.getByText("Steady")).toBeTruthy();
});

it("ignores the old session's audio once a new session is listening", async () => {
  const closing = holdClose();
  await press("Start");
  await bandPlays(5);
  await press("Stop");
  await press("Start");
  await bandPlays(14);
  closing.changeState();
  await bandPlays(1);
  await closing.finish();
  await press("Stop");

  const series = vi.mocked(saveSession).mock.calls[1]![0].bpmTimeSeries;
  const times = series.map((p) => p.timestamp);
  expect(times.at(-1)).toBe(15_000);
  expect(times.slice(1).every((t, i) => t - times[i]! === 1000)).toBe(true);
  expect(series.at(-1)!.bpm).toBeCloseTo(117, 0);
});

/** Holds the next recording to stop in the middle of finishing until `finish`. */
function holdRecording() {
  const stop = MediaRecorder.prototype.stop;
  let finish = () => {};
  vi.spyOn(MediaRecorder.prototype, "stop").mockImplementationOnce(function (this: MediaRecorder) {
    finish = () => stop.call(this);
  });
  return { finish: () => act(async () => finish()) };
}

it("saves once, with its recording, when you press Stop again while the recording finishes", async () => {
  const recording = holdRecording();
  await press("Start");
  await bandPlays(5);
  await press("Stop");
  await press("Stop");

  expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  expect(saveSession).not.toHaveBeenCalled();

  await recording.finish();
  expect(saveSession).toHaveBeenCalledOnce();
  expect(vi.mocked(saveSession).mock.calls[0]![0].audioBlob?.size).toBe(5);

  await press("Start");
  expect(button("Stop").disabled).toBe(false);
});
