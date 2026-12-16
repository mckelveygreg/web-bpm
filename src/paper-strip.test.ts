import { expect, it } from "vitest";
import { paperAt } from "./paper-strip";
import type { BpmDataPoint } from "./types";

/** One reading a second from the first second; null is silence. */
function readings(bpms: (number | null)[], rest: Partial<BpmDataPoint> = {}): BpmDataPoint[] {
  return bpms.map((bpm, i) => ({ timestamp: (i + 1) * 1000, bpm, confidence: 1, ...rest }));
}

const wholeSession = { secondsBehind: 150, secondsAhead: 0, sessionTargetBpm: null };

it("leaves a gap where the band stopped between tunes", () => {
  const { stretches } = paperAt(readings([100, 101, null, null, 120]), { ...wholeSession, at: 5000 });

  expect(stretches.map((points) => points.map(({ bpm }) => bpm))).toEqual([[100, 101], [120]]);
});

it("marks each target for as long as it was set", () => {
  const series = [
    ...readings([118, 118], { targetBpm: 120 }),
    ...readings([118, 118, 118], { targetBpm: null }).slice(2),
    ...readings([118, 118, 118, 118, 118], { targetBpm: 116 }).slice(3),
  ];

  expect(paperAt(series, { ...wholeSession, at: 5000 }).targets).toEqual([
    { bpm: 120, from: 1000, to: 3000 },
    { bpm: 116, from: 4000, to: 5000 },
  ]);
});

it("marks the session's one target in an older session", () => {
  const paper = paperAt(readings([118, 118, 118]), { ...wholeSession, at: 3000, sessionTargetBpm: 120 });

  expect(paper.targets).toEqual([{ bpm: 120, from: 1000, to: 3000 }]);
  expect(paper.middle).toBe(120);
});

it("puts the target at that moment in the middle, or else the tempo of that tune", () => {
  const series = readings([90, 90, 90, 90, null, 119, 120, 121]);
  expect(paperAt(series, { ...wholeSession, at: 4000 }).middle).toBe(90);
  expect(paperAt(series, { ...wholeSession, at: 5000 }).middle).toBe(90);
  expect(paperAt(series, { ...wholeSession, at: 8000 }).middle).toBe(120);

  const changed = [
    ...readings([118, 118], { targetBpm: 120 }),
    ...readings([118, 118, 118], { targetBpm: 100 }).slice(2),
  ];
  expect(paperAt(changed, { ...wholeSession, at: 2000 }).middle).toBe(120);
  expect(paperAt(changed, { ...wholeSession, at: 3000 }).middle).toBe(100);
});

it("has the pen down only on a steady tempo", () => {
  const series = [
    { timestamp: 1000, bpm: 140, confidence: 0.2, isSettling: true },
    ...readings([0, 117, null]).slice(1),
  ];
  const penAt = (at: number) => paperAt(series, { ...wholeSession, at }).penBpm;

  expect(penAt(0)).toBeNull();
  expect(penAt(1000)).toBeNull();
  expect(penAt(2000)).toBe(117);
  expect(penAt(2500)).toBe(117);
  expect(penAt(3000)).toBeNull();
});

it("gives only the paper in sight from a three-hour session", () => {
  const series = readings(Array.from({ length: 10_800 }, () => 117));
  const { stretches } = paperAt(series, { at: 5_000_500, secondsBehind: 100, secondsAhead: 50, sessionTargetBpm: 120 });

  // One reading past each edge, so the line runs off the paper.
  expect(stretches).toHaveLength(1);
  expect(stretches[0]![0]!.timestamp).toBe(4_900_000);
  expect(stretches[0]!.at(-1)!.timestamp).toBe(5_051_000);
});

it("is blank paper before the first reading", () => {
  expect(paperAt([], { ...wholeSession, at: 0, sessionTargetBpm: 96 })).toEqual({
    stretches: [],
    targets: [],
    targetBpm: 96,
    middle: 96,
    penBpm: null,
  });
});
