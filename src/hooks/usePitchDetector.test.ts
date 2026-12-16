// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { installFakeMicrophone } from "../test/fake-microphone";
import { usePitchDetector } from "./usePitchDetector";

const SAMPLE_RATE = 48000;
let readAt: number[];

beforeEach(() => {
  vi.useFakeTimers();
  readAt = [];
  installFakeMicrophone(SAMPLE_RATE);
  // The fake microphone's analyser hears silence; this one hears an open A.
  vi.spyOn(AudioContext.prototype, "createAnalyser").mockImplementation(
    () =>
      ({
        fftSize: 2048,
        disconnect() {},
        getFloatTimeDomainData(buffer: Float32Array) {
          readAt.push(Date.now());
          const start = (Date.now() / 1000) % 1;
          buffer.forEach((_, i) => {
            buffer[i] = 0.3 * Math.sin(2 * Math.PI * 440 * (start + i / SAMPLE_RATE));
          });
        },
      }) as unknown as AnalyserNode,
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("reads the note at a steady rate of at least 10 a second until stopped", async () => {
  const { result } = renderHook(() => usePitchDetector());
  await act(() => result.current.start());
  act(() => vi.advanceTimersByTime(2000));

  expect(result.current).toMatchObject({ note: "A", octave: 4 });
  expect(result.current.frequency).toBeCloseTo(440, 1);
  expect(result.current.cents).toBeCloseTo(0);
  expect(readAt.length).toBeGreaterThanOrEqual(20);
  const gaps = readAt.slice(1).map((at, i) => at - readAt[i]!);
  expect(new Set(gaps).size).toBe(1);

  await act(() => result.current.stop());
  const reads = readAt.length;
  vi.advanceTimersByTime(1000);

  expect(readAt).toHaveLength(reads);
  expect(result.current.note).toBeNull();
});
