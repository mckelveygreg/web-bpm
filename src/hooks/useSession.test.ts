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

it("saves a target set while the microphone permission is pending, and asks for no details", async () => {
  const prompt = await mic.holdPrompt();
  let started = Promise.resolve();
  await act(async () => {
    started = session.current.start(true);
  });
  act(() => session.current.setTarget(104));
  await prompt.allow();
  await act(() => started);
  await act(() => session.current.stop());

  expect(vi.mocked(saveSession).mock.calls[0]![0]).toMatchObject({
    name: expect.stringMatching(/^Session \d/),
    venue: "",
    genre: "",
    notes: "",
    targetBpm: 104,
  });
});

it("keeps a stopped session apart when another starts before its audio closes", async () => {
  let finishClosing = () => {};
  vi.spyOn(AudioContext.prototype, "close").mockReturnValueOnce(
    new Promise((resolve) => (finishClosing = resolve)),
  );
  act(() => session.current.setTarget(120));
  await act(() => session.current.start(true));
  let stopped: Promise<unknown> = Promise.resolve();
  await act(async () => {
    stopped = session.current.stop();
  });

  act(() => session.current.setTarget(90));
  await act(() => session.current.start(true));
  await act(async () => {
    finishClosing();
    await stopped;
  });
  await act(() => session.current.stop());

  const saved = vi.mocked(saveSession).mock.calls.map(([one]) => one);
  expect(saved.map(({ targetBpm }) => targetBpm)).toEqual([120, 90]);
  expect(saved[0]!.id).not.toBe(saved[1]!.id);
  expect(saved[0]!.audioBlob).toBeTruthy();
  expect(saved[1]!.audioBlob).toBeTruthy();
  expect(saved[0]!.audioBlob).not.toBe(saved[1]!.audioBlob);
});
