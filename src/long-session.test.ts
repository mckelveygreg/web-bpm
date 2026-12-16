// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useSession } from "./hooks/useSession";
import { saveSession } from "./services/db";
import { installFakeMicrophone } from "./test/fake-microphone";

vi.mock("./services/db", () => ({ saveSession: vi.fn(async () => {}) }));
// Working out a real tempo for a whole day would take a minute.
vi.mock("./tempo-tracker", () => ({
  NO_READING: { bpm: null, confidence: 0, isSteady: false },
  createTempoTracker: () => ({
    push: () => ({ bpm: 117, confidence: 1, isSteady: true }),
    setTarget() {},
  }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("saves a whole day from its start, and gives the screen only the last few minutes", async () => {
  const HOURS = 24;
  vi.useFakeTimers({ toFake: ["Date"] });
  const mic = installFakeMicrophone(48000);
  const { result } = renderHook(() => useSession());
  await act(() => result.current.start(false));
  const sound = new Float32Array(128);
  for (let minute = 0; minute < HOURS * 60; minute++) {
    act(() => {
      for (let i = 0; i < 60; i++) {
        vi.setSystemTime(Date.now() + 1000);
        mic.play(sound);
      }
    });
  }

  const shown = result.current.recentSeries;
  await act(() => result.current.stop());
  const saved = vi.mocked(saveSession).mock.calls[0]![0].bpmTimeSeries;
  expect(saved).toHaveLength(HOURS * 60 * 60);
  expect(saved[0]!.timestamp).toBe(1000);
  expect(saved.at(-1)!.timestamp).toBe(HOURS * 60 * 60 * 1000);

  expect(shown.at(-1)).toEqual(saved.at(-1));
  expect(shown.at(-1)!.timestamp - shown[0]!.timestamp).toBeGreaterThanOrEqual(180_000);
  expect(shown.length).toBeLessThan(1000);
});
