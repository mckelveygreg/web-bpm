import { expect, it } from "vitest";
import { steadyStretches } from "../src/steady-stretches";

const reading = (seconds: number, bpm: number | null, isSettling?: boolean) => ({
  timestamp: seconds * 1000,
  bpm,
  confidence: 1,
  isSettling,
});

const bpms = (...series: ReturnType<typeof reading>[]) =>
  steadyStretches(series).map((points) => points.map(({ bpm }) => bpm));

it("leaves a gap where no beat was heard", () => {
  expect(bpms(reading(1, 110), reading(2, 111), reading(3, null), reading(4, 120))).toEqual([
    [110, 111],
    [120],
  ]);
});

it("leaves out tempos that were still settling", () => {
  expect(bpms(reading(1, 92, true), reading(2, 116), reading(3, 117))).toEqual([[116, 117]]);
});

it("leaves a gap where the app was asleep", () => {
  expect(bpms(reading(1, 110), reading(60, 112))).toEqual([[110], [112]]);
});

it("has nothing to draw before the first tempo", () => {
  expect(bpms()).toEqual([]);
});
