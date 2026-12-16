// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeMicrophone } from "../test/fake-microphone";
import { useTempoAnalyzer } from "./useTempoAnalyzer";

let mic: ReturnType<typeof installFakeMicrophone>;
let hook: ReturnType<typeof renderHook<ReturnType<typeof useTempoAnalyzer>, unknown>>;
const analyzer = () => hook.result.current;

beforeEach(() => {
  mic = installFakeMicrophone(48000);
  hook = renderHook(() => useTempoAnalyzer());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const openedStreams = () => Promise.all(mic.getUserMedia.mock.results.map(({ value }) => value));

/** Starts, and gives how that went once it is known. */
async function start() {
  const outcome = { current: "pending" };
  await act(async () => {
    analyzer().start().then(
      () => (outcome.current = "listening"),
      () => (outcome.current = "cancelled"),
    );
  });
  return outcome;
}

describe.each(["prompt", "resume", "worklet"] as const)("while a start waits for its %s", (step) => {
  const hold = async () =>
    step === "prompt" ? (await mic.holdPrompt()).allow : mic.holdAudio(step).finish;

  it.each([
    ["a stop", () => act(() => analyzer().stop())],
    ["leaving", async () => hook.unmount()],
  ])("%s closes everything it opened", async (_, finish) => {
    const letItSettle = await hold();
    const outcome = await start();
    await finish();
    await letItSettle();

    expect(outcome.current).toBe("cancelled");
    expect(mic.openContexts()).toBe(0);
    expect((await openedStreams()).some((stream) => stream.active)).toBe(false);
  });

  it("starting again leaves only the newer start running", async () => {
    const letItSettle = await hold();
    const older = await start();
    const newer = await start();
    await letItSettle();

    expect(older.current).toBe("cancelled");
    expect(newer.current).toBe("listening");
    expect(analyzer().isActive).toBe(true);
    expect(mic.isListening()).toBe(true);
    expect(mic.openContexts()).toBe(1);

    await act(() => analyzer().stop());
    expect(mic.openContexts()).toBe(0);
    expect((await openedStreams()).some((stream) => stream.active)).toBe(false);
  });
});

it("closes a running start when another begins", async () => {
  await start();
  await start();
  expect(mic.openContexts()).toBe(1);
  expect(mic.isListening()).toBe(true);

  await act(() => analyzer().stop());
  expect(mic.openContexts()).toBe(0);
  expect((await openedStreams()).some((stream) => stream.active)).toBe(false);
});

it("isn't active after a second start is refused", async () => {
  await start();
  const stream = (await openedStreams())[0]!;
  stream.getTracks()[0]!.stop();
  mic.getUserMedia.mockRejectedValueOnce(new Error("Permission denied"));
  await start();

  expect(analyzer().isActive).toBe(false);
  expect(mic.openContexts()).toBe(0);
});
