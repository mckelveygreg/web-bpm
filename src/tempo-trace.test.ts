import { expect, it } from "vitest";
import { tempoTrace } from "./tempo-trace";

const steady = (seconds: number, bpm: number | null) => ({ timestamp: seconds * 1000, bpm, confidence: 1 });

it("draws higher for faster, across the whole session", () => {
  expect(tempoTrace([steady(0, 100), steady(1, 112), steady(2, 124)])).toBe("M0 22.0L0 22.0L50 12.0L100 2.0");
});

it("keeps a small change small", () => {
  expect(tempoTrace([steady(0, 119), steady(2, 121)])).toBe("M0 12.8L0 12.8L100 11.2");
});

it("leaves a gap for a break", () => {
  const trace = tempoTrace([steady(0, 120), steady(1, 120), steady(2, null), steady(3, 120), steady(4, 120)]);
  expect(trace.match(/M/g)).toHaveLength(2);
});

it("doesn't grow with a long session", () => {
  const hours = Array.from({ length: 10_000 }, (_, i) => steady(i, 120));
  expect(tempoTrace(hours).match(/L/g)!.length).toBeLessThan(110);
});

it("is empty without a tempo", () => {
  expect(tempoTrace([])).toBe("");
});
