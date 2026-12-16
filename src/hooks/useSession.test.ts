// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { saveSession } from "../services/db";
import { installFakeMicrophone } from "../test/fake-microphone";
import { useSession, type UseSessionReturn } from "./useSession";

vi.mock("../services/db", () => ({ saveSession: vi.fn(async () => {}) }));

let mic: ReturnType<typeof installFakeMicrophone>;
let session: { current: UseSessionReturn };

beforeEach(() => {
  mic = installFakeMicrophone(48000);
  session = renderHook(() => useSession()).result;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.clear();
});

const setDetails = (details: { name?: string; venue?: string }) =>
  act(async () => session.current.setMetadata((before) => ({ ...before, ...details })));

it("saves the details given before Start and while the microphone permission is pending", async () => {
  const prompt = await mic.holdPrompt();
  await setDetails({ name: "Friday practice" });
  let started = Promise.resolve();
  await act(async () => {
    started = session.current.start(true);
  });
  await setDetails({ venue: "The barn" });
  await prompt.allow();
  await act(() => started);
  await act(() => session.current.stop());

  expect(vi.mocked(saveSession).mock.calls[0]![0]).toMatchObject({
    name: "Friday practice",
    venue: "The barn",
  });
});

it("keeps a stopped session's name when another starts before its audio closes", async () => {
  let finishClosing = () => {};
  vi.spyOn(AudioContext.prototype, "close").mockReturnValueOnce(
    new Promise((resolve) => (finishClosing = resolve)),
  );
  await setDetails({ name: "First set" });
  act(() => session.current.setTarget(120));
  await act(() => session.current.start(true));
  let stopped: Promise<unknown> = Promise.resolve();
  await act(async () => {
    stopped = session.current.stop();
  });

  await setDetails({ name: "Second set" });
  act(() => session.current.setTarget(90));
  await act(() => session.current.start(true));
  await act(async () => {
    finishClosing();
    await stopped;
  });
  await act(() => session.current.stop());

  const saved = vi.mocked(saveSession).mock.calls.map(([{ name, targetBpm }]) => ({ name, targetBpm }));
  expect(saved).toEqual([
    { name: "First set", targetBpm: 120 },
    { name: "Second set", targetBpm: 90 },
  ]);
});
