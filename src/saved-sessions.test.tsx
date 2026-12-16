// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { installFakeMicrophone } from "./test/fake-microphone";
import type { BpmDataPoint, Session } from "./types";

let saved: Session[];
/** Stands in for running out of space. */
let isFull = false;
vi.mock("./services/db", () => ({
  editSession: async (id: string, edits: Partial<Session>) => {
    if (isFull) throw new DOMException("", "QuotaExceededError");
    saved = saved.map((session) => (session.id === id ? { ...session, ...edits } : session));
  },
  deleteSession: async (id: string) => {
    if (isFull) throw new DOMException("", "QuotaExceededError");
    saved = saved.filter((session) => session.id !== id);
  },
  getAllSessions: async () => saved,
  getSession: async (id: string) => saved.find((session) => session.id === id),
  getSessionsSize: async () => 0,
}));

/**
 * Stands in for the browser's audio player, which jsdom lacks. It never learns
 * any lengths. As in a browser, a pause turns down a play that hasn't begun,
 * and says so a moment later.
 */
class FakeAudio extends EventTarget {
  static latest: FakeAudio | null = null;
  paused = true;
  currentTime = 0;
  duration = NaN;
  seeking = false;
  seekable = { length: 0 };
  allowPlay = () => {};
  private refusePlay = () => {};
  constructor() {
    super();
    FakeAudio.latest = this;
  }
  play() {
    this.paused = false;
    return new Promise<void>((resolve, reject) => {
      this.allowPlay = resolve;
      this.refusePlay = () => reject(new DOMException("Interrupted by a pause", "AbortError"));
    });
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.refusePlay();
    setTimeout(() => this.dispatchEvent(new Event("pause")));
  }
}

beforeEach(() => {
  isFull = false;
  // jsdom has dialogs but can't open them.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  installFakeMicrophone(48000);
  FakeAudio.latest = null;
  vi.stubGlobal("Audio", FakeAudio);
  URL.createObjectURL = () => "blob:audio";
  URL.revokeObjectURL = () => {};
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  Reflect.deleteProperty(URL, "createObjectURL");
  Reflect.deleteProperty(URL, "revokeObjectURL");
  localStorage.clear();
});

/** A reading every second, each at the next of these tempos. */
const readings = (bpms: (number | null)[], more: Partial<BpmDataPoint> = {}): BpmDataPoint[] =>
  bpms.map((bpm, i) => ({ timestamp: (i + 1) * 1000, bpm, confidence: 1, ...more }));

const session = (more: Partial<Session>): Session => ({
  id: "one",
  name: "Session 12/1/2026",
  venue: "",
  genre: "",
  notes: "",
  createdAt: new Date(2026, 11, 1, 19, 30),
  duration: 60_000,
  targetBpm: null,
  bpmTimeSeries: [],
  ...more,
});

async function press(name: string | RegExp) {
  await act(async () => fireEvent.click(screen.getByRole("button", { name })));
}

async function showList(...sessions: Session[]) {
  saved = sessions;
  render(<App />);
  await press("Sessions");
}

const strip = () => screen.getByRole("slider", { name: "Moment" });
const moment = () => strip().getAttribute("aria-valuetext");
const pressKey = (key: string) => act(async () => fireEvent.keyDown(strip(), { key }));

it("says how to make a first session when there are none", async () => {
  await showList();
  expect(screen.getByText(/press Start/)).toBeTruthy();
});

it("lists the median tempo, leaving out guesses", async () => {
  await showList(
    session({
      bpmTimeSeries: [
        ...readings([60, 60, 60, 60, 60], { isSettling: true }),
        ...readings([null, 100, 101, 140]).map((r) => ({ ...r, timestamp: r.timestamp + 5000 })),
      ],
    }),
  );
  expect(screen.getByRole("button", { name: /^101 BPM\s*Dec 1, 2026/ })).toBeTruthy();
});

it("says so when a session never had a steady tempo", async () => {
  await showList(session({ bpmTimeSeries: readings([90, 120], { isSettling: true }) }));
  await press(/^No steady tempo/);
  expect(screen.getByText("No steady tempo")).toBeTruthy();
});

it("shows the paper strip and no player for a session without audio", async () => {
  await showList(session({ bpmTimeSeries: readings(Array(60).fill(120)) }));
  await press(/^120 BPM/);
  expect(screen.queryByRole("button", { name: "Play" })).toBeNull();

  await pressKey("ArrowUp");
  expect(moment()).toBe("0:05, 120 BPM");
  await pressKey("End");
  expect(moment()).toBe("1:00, 120 BPM");
  await pressKey("ArrowUp");
  expect(moment()).toBe("1:00, 120 BPM");
  await pressKey("Home");
  expect(strip().getAttribute("aria-valuenow")).toBe("0");
});

it("shows the target there was at each moment, starting with the first", async () => {
  const targets = [110, null, 130];
  const bpmTimeSeries = readings(Array(30).fill(120)).map((reading, i) => ({
    ...reading,
    targetBpm: targets[Math.floor(i / 10)]!,
  }));
  await showList(session({ bpmTimeSeries, targetBpm: 130 }));
  await press(/^120 BPM/);

  expect(screen.getByText("Target 110")).toBeTruthy();
  await pressKey("ArrowUp");
  expect(moment()).toBe("0:05, 120 BPM, target 110");
  for (let i = 0; i < 2; i++) await pressKey("ArrowUp");
  expect(moment()).toBe("0:15, 120 BPM");
  expect(screen.queryByText(/^Target/)).toBeNull();
  await pressKey("End");
  expect(screen.getByText("Target 130")).toBeTruthy();
});

it("uses an older session's one target throughout", async () => {
  await showList(session({ bpmTimeSeries: readings(Array(30).fill(120)), targetBpm: 118 }));
  await press(/^120 BPM/);
  expect(screen.getByText("Target 118")).toBeTruthy();
  await pressKey("End");
  expect(moment()).toBe("0:30, 120 BPM, target 118");
});

it("moves audio that isn't ready yet once it is", async () => {
  await showList(session({ bpmTimeSeries: readings(Array(30).fill(120)), audioBlob: new Blob(["x"]) }));
  await press(/^120 BPM/);
  const audio = FakeAudio.latest!;
  await pressKey("ArrowUp");
  await press("Play");
  expect(audio.currentTime).toBe(0);

  await act(async () => audio.dispatchEvent(new Event("loadedmetadata")));
  expect(audio.currentTime).toBe(5);
  expect(audio.paused).toBe(false);
});

it("stops the audio on leaving, even while it is still starting", async () => {
  await showList(session({ bpmTimeSeries: readings([120]), audioBlob: new Blob(["x"]) }));
  await press(/^120 BPM/);
  const audio = FakeAudio.latest!;
  await press("Play");
  await press("Sessions");
  await act(async () => {
    audio.allowPlay();
    audio.dispatchEvent(new Event("loadedmetadata"));
  });
  expect(audio.paused).toBe(true);
});

describe.each([
  ["is loading", false],
  ["is starting", true],
])("while the audio %s", (_, isLoaded) => {
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 5)));

  async function pressPlay() {
    await showList(session({ bpmTimeSeries: readings([120]), audioBlob: new Blob(["x"]) }));
    await press(/^120 BPM/);
    const audio = FakeAudio.latest!;
    const load = () => act(async () => audio.dispatchEvent(new Event("loadedmetadata")));
    if (isLoaded) await load();
    await press("Play");
    return {
      audio,
      finish: async () => {
        if (!isLoaded) await load();
        await act(async () => audio.allowPlay());
        await settle();
      },
    };
  }

  it("stays paused after Pause", async () => {
    const { audio, finish } = await pressPlay();
    await press("Pause");
    await finish();
    expect(audio.paused).toBe(true);
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
  });

  it("plays after Pause and then Play", async () => {
    const { audio, finish } = await pressPlay();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    await finish();
    expect(audio.paused).toBe(false);
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();

    await press("Pause");
    await settle();
    expect(audio.paused).toBe(true);
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
  });
});

it("says when the audio won't play, and keeps the strip", async () => {
  await showList(session({ bpmTimeSeries: readings(Array(30).fill(120)), audioBlob: new Blob(["x"]) }));
  await press(/^120 BPM/);
  await act(async () => FakeAudio.latest!.dispatchEvent(new Event("error")));
  expect(screen.getByText("Audio won't play")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Play" })).toBeNull();
  await pressKey("ArrowUp");
  expect(moment()).toBe("0:05, 120 BPM");
});

it("says when a session can't be opened", async () => {
  await showList(session({ bpmTimeSeries: readings([120]) }));
  saved = [];
  await press(/^120 BPM/);
  expect(screen.getByText("This session can't be opened.")).toBeTruthy();
});

const type = (field: string, value: string) =>
  act(async () => fireEvent.change(screen.getByRole("textbox", { name: field }), { target: { value } }));

it("shows a name and notes given afterwards, and the name in the list", async () => {
  await showList(session({ bpmTimeSeries: readings([120]) }));
  await press(/^120 BPM/);
  await press("Name and notes");
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Name" }).value).toBe("");
  expect(screen.queryByRole("textbox", { name: /venue|genre/i })).toBeNull();
  await type("Name", "Session 3");
  await type("Notes", "Rushed the bridge");
  await press("Done");
  expect(screen.getByRole("heading", { name: "Session 3" })).toBeTruthy();
  expect(screen.getByText("Rushed the bridge")).toBeTruthy();

  await press("Sessions");
  expect(screen.getByRole("button", { name: /Session 3/ })).toBeTruthy();
});

it("shows a star in the list", async () => {
  await showList(session({ bpmTimeSeries: readings([120]) }));
  expect(screen.queryByText("Starred")).toBeNull();
  await press(/^120 BPM/);
  await press("Star");
  expect(screen.getByRole("button", { name: "Starred" }).getAttribute("aria-pressed")).toBe("true");
  await press("Sessions");
  expect(screen.getByText("Starred")).toBeTruthy();
});

it("saves what was typed when the app is put away", async () => {
  await showList(session({ bpmTimeSeries: readings([120]) }));
  await press(/^120 BPM/);
  await press("Name and notes");
  await type("Name", "Porch");
  await act(async () => window.dispatchEvent(new Event("pagehide")));
  expect(saved[0]!.name).toBe("Porch");
});

it("keeps the audio playing through edits", async () => {
  await showList(session({ bpmTimeSeries: readings([120]), audioBlob: new Blob(["x"]) }));
  await press(/^120 BPM/);
  const audio = FakeAudio.latest!;
  await press("Play");
  await press("Star");
  await press("Name and notes");
  await type("Name", "Porch");
  await press("Done");
  expect(FakeAudio.latest).toBe(audio);
  expect(audio.paused).toBe(false);
});

it("explains an edit that can't be saved, keeps it, and saves it on leaving", async () => {
  await showList(session({ bpmTimeSeries: readings([120]) }));
  await press(/^120 BPM/);
  isFull = true;
  await press("Name and notes");
  await type("Name", "Porch");
  await press("Done");
  expect(screen.getByText(/^Changes not saved/)).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Porch" })).toBeTruthy();

  isFull = false;
  await press("Sessions");
  expect(screen.getByRole("button", { name: /Porch/ })).toBeTruthy();
  expect(screen.queryByText(/^Changes not saved/)).toBeNull();
});

it("explains a session that can't be deleted, and stays in it", async () => {
  await showList(session({ bpmTimeSeries: readings([120]) }));
  await press(/^120 BPM/);
  isFull = true;
  await press("Delete");
  await act(async () =>
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" })),
  );
  expect(screen.getByText(/^Session not deleted/)).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(strip()).toBeTruthy();
});
