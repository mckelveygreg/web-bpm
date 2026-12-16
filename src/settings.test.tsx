// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { installFakeMicrophone } from "./test/fake-microphone";
import { markUpdateReady } from "./services/pwaUpdate";
import type { Session } from "./types";

let saved: Session[];
let saving: Promise<void>;
let isBroken: boolean;
vi.mock("./services/db", () => ({
  saveSession: async (session: Session) => {
    await saving;
    saved = [...saved, session];
  },
  getAllSessions: async () => {
    if (isBroken) throw new Error("Storage is blocked");
    return saved;
  },
  deleteUnstarredSessions: async (ids: string[]) => {
    if (isBroken) throw new Error("Storage is blocked");
    saved = saved.filter(({ id, starred }) => starred || !ids.includes(id));
  },
  getSessionsSize: async () => saved.length * 1024 * 1024,
}));

let mic: ReturnType<typeof installFakeMicrophone>;

beforeEach(() => {
  mic = installFakeMicrophone(48000);
  saved = [];
  saving = Promise.resolve();
  isBroken = false;
  // jsdom lacks these.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

const session = (id: string, starred: boolean): Session => ({
  id,
  starred,
  name: id,
  venue: "",
  genre: "",
  notes: "",
  createdAt: new Date(2026, 11, 1),
  duration: 60_000,
  targetBpm: null,
  bpmTimeSeries: [],
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
  localStorage.clear();
});

async function press(name: string | RegExp) {
  await act(async () => fireEvent.click(screen.getByRole("button", { name })));
}

async function openSettings() {
  await press("Sessions");
  await press("Settings");
}

const recordAudio = () => screen.getByRole("switch", { name: "Record audio" });
const isOn = () => recordAudio().getAttribute("aria-checked") === "true";
const hear = () => act(async () => mic.play(new Float32Array(48000)));

it("records audio until that is turned off, and remembers it", async () => {
  render(<App />);
  await openSettings();
  expect(isOn()).toBe(true);
  await act(async () => fireEvent.click(recordAudio()));
  expect(isOn()).toBe(false);

  cleanup();
  render(<App />);
  await press("Start");
  expect(screen.getByText("Listening")).toBeTruthy();
  expect(screen.queryByText("Recording")).toBeNull();
  await hear();
  await press("Stop");
  expect(saved).toHaveLength(1);
  expect(saved[0]!.audioBlob).toBeUndefined();

  await openSettings();
  expect(isOn()).toBe(false);
  await act(async () => fireEvent.click(recordAudio()));
  await press("Live");
  await press("Start");
  expect(screen.getByText("Recording")).toBeTruthy();
  await hear();
  await press("Stop");
  expect(saved[1]!.audioBlob?.size).toBe(1);
});

it("leaves a running session's recording alone, and says so", async () => {
  render(<App />);
  await press("Start");
  await openSettings();
  expect(screen.queryByText(/next session/)).toBeNull();
  await act(async () => fireEvent.click(recordAudio()));
  expect(screen.getByText("This session is still recording. Off from the next session.")).toBeTruthy();

  await press("Live · running");
  expect(screen.getByText("Recording")).toBeTruthy();
});

it("carries on without audio when the browser can't record", async () => {
  vi.stubGlobal("MediaRecorder", undefined);
  render(<App />);
  await press("Start");
  expect(screen.getByText("Listening")).toBeTruthy();
  expect(screen.queryByText("Recording")).toBeNull();
  expect(screen.queryByRole("button", { name: "OK" })).toBeNull();
  await press("Stop");
  expect(saved).toHaveLength(1);
});

it("stops saying Recording when the recorder ends by itself, and keeps what it had", async () => {
  const begin = vi.spyOn(MediaRecorder.prototype, "start");
  render(<App />);
  await press("Start");
  await hear();
  await act(async () => (begin.mock.contexts[0] as MediaRecorder).stop());
  expect(screen.queryByText("Recording")).toBeNull();

  await hear();
  await press("Stop");
  expect(saved[0]!.audioBlob?.size).toBe(1);
});

it("shows the space used, and deletes the unstarred sessions together after asking", async () => {
  saved = [session("a", false), session("b", true), session("c", false)];
  render(<App />);
  await openSettings();
  expect(screen.getByText("3.0 MB")).toBeTruthy();
  expect(screen.getByText("in 3 sessions")).toBeTruthy();

  await press("Delete unstarred");
  expect(screen.getByText("Delete 2 unstarred sessions for good?")).toBeTruthy();
  await press("Keep");
  expect(saved).toHaveLength(3);

  await press("Delete unstarred");
  await press("Delete");
  expect(saved.map(({ id }) => id)).toEqual(["b"]);
  expect(screen.getByText("in 1 session")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Delete unstarred" })).toBeNull();
});

it("keeps a session that finishes saving while it asks what to delete", async () => {
  saved = [session("a", false)];
  let finishSaving = () => {};
  saving = new Promise((resolve) => (finishSaving = resolve));
  render(<App />);
  await press("Start");
  await press("Stop");
  await openSettings();
  await press("Delete unstarred");
  expect(screen.getByText("Delete 1 unstarred session for good?")).toBeTruthy();

  await act(async () => finishSaving());
  expect(screen.getByText("Delete 1 unstarred session for good?")).toBeTruthy();
  await press("Delete");
  expect(saved).toHaveLength(1);
  expect(saved[0]!.id).not.toBe("a");
  expect(screen.getByText("in 1 session")).toBeTruthy();
});

it("says when sessions can't be deleted or opened", async () => {
  saved = [session("a", false)];
  render(<App />);
  await openSettings();
  isBroken = true;
  await press("Delete unstarred");
  await press("Delete");
  expect(screen.getByText("The sessions weren't deleted. Try again.")).toBeTruthy();

  await press("Sessions");
  expect(screen.getByText("Saved sessions can't be opened.")).toBeTruthy();
  await press("Settings");
  expect(screen.getByText("Saved sessions can't be opened.")).toBeTruthy();
  expect(recordAudio()).toBeTruthy();
});

/** Stands in for the installed app's service worker, which jsdom lacks. */
function installServiceWorker() {
  const worker = Object.assign(new EventTarget(), { state: "installing" });
  const registration = { installing: null as typeof worker | null, waiting: null, update: vi.fn(async () => {}) };
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration: async () => registration },
  });
  const reload = vi.fn();
  vi.stubGlobal("location", { reload });
  return {
    registration,
    reload,
    /** A newer version is published, so the next check finds it. */
    publish: () => registration.update.mockImplementation(async () => void (registration.installing = worker)),
    becomes: (state: "activated" | "redundant") =>
      act(async () => {
        worker.state = state;
        worker.dispatchEvent(new Event("statechange"));
      }),
  };
}

it("shows the version and the source, and says when there is nothing newer", async () => {
  const { reload } = installServiceWorker();
  render(<App />);
  await openSettings();
  expect(screen.getByText("Version test (test)")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Source on GitHub" }).getAttribute("href")).toBe(
    "https://github.com/mckelveygreg/web-bpm",
  );

  await press("Check for update");
  expect(screen.getByText("This is the latest version.")).toBeTruthy();
  expect(reload).not.toHaveBeenCalled();
});

it("says when it can't check for an update, or download it", async () => {
  const app = installServiceWorker();
  app.registration.update.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  render(<App />);
  await openSettings();
  await press("Check for update");
  expect(screen.getByText("Couldn't update. Check your connection and try again.")).toBeTruthy();

  app.publish();
  await press("Check for update");
  expect(screen.getByText("Looking for an update")).toBeTruthy();
  await app.becomes("redundant");
  expect(screen.getByText("Couldn't update. Check your connection and try again.")).toBeTruthy();
  expect(app.reload).not.toHaveBeenCalled();
});

it("loads an update only once the running session is saved", async () => {
  const app = installServiceWorker();
  app.publish();
  let finishSaving = () => {};
  saving = new Promise((resolve) => (finishSaving = resolve));
  render(<App />);
  await press("Start");
  await openSettings();
  await press("Check for update");
  await app.becomes("activated");
  expect(screen.getByText("Update ready. It loads after this session.")).toBeTruthy();

  await press("Live · running");
  await press("Stop");
  expect(app.reload).not.toHaveBeenCalled();

  vi.useFakeTimers();
  await act(async () => finishSaving());
  expect(screen.getByText(/^Session saved/)).toBeTruthy();
  expect(app.reload).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(5000));
  vi.useRealTimers();
  expect(saved).toHaveLength(1);
  expect(app.reload).toHaveBeenCalledOnce();
});

it("shows a session in the list once it has finished saving", async () => {
  let finishSaving = () => {};
  saving = new Promise((resolve) => (finishSaving = resolve));
  render(<App />);
  await press("Start");
  await press("Stop");
  await press("Sessions");
  expect(screen.queryByRole("listitem")).toBeNull();

  await act(async () => finishSaving());
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
});

it.each([
  ["the tuner is open", () => press("Tuner"), () => press("Live")],
  [
    "a reference tone plays",
    async () => {
      await press("Tuner");
      await press("A");
    },
    () => press("Sessions"),
  ],
  ["a target is being set", () => press("Target 120"), () => press("Done")],
  ["the pulse runs", () => press("Pulse"), () => press("Pulse")],
  ["the pulse runs, until Live is left", () => press("Pulse"), () => press("Sessions")],
  [
    "a target is being set, until Live is left",
    () => press("Target 120"),
    () => press("Sessions"),
  ],
])("holds an update back while %s, then loads it", async (_, begin, end) => {
  const { reload } = installServiceWorker();
  localStorage.setItem("targetBpm", "120");
  render(<App />);
  await begin();
  await act(async () => markUpdateReady());
  expect(reload).not.toHaveBeenCalled();

  await end();
  expect(reload).toHaveBeenCalledOnce();
});

it("loads an update at once when no session is running", async () => {
  const app = installServiceWorker();
  app.publish();
  render(<App />);
  await openSettings();
  await press("Check for update");
  await app.becomes("activated");
  expect(app.reload).toHaveBeenCalledOnce();
});
