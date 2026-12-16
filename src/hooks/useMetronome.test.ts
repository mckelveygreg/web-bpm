// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FakeAudioContext } from "../test/fake-audio-context";
import { useMetronome } from "./useMetronome";

beforeEach(() => {
  vi.useFakeTimers();
  FakeAudioContext.instances = [];
  vi.stubGlobal("AudioContext", FakeAudioContext);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("leaving the page stops the metronome", () => {
  const { result, unmount } = renderHook(() => useMetronome());
  act(() => result.current.start(120));
  act(() => vi.advanceTimersByTime(2000));
  const [ctx] = FakeAudioContext.instances;
  const clicks = ctx!.oscillators.length;
  expect(clicks).toBeGreaterThan(1);

  unmount();
  vi.advanceTimersByTime(5000);

  expect(ctx!.oscillators).toHaveLength(clicks);
  expect(ctx!.closed).toBe(true);
});
