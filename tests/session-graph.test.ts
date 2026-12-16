import { describe, expect, test } from "vitest";
import { graphRange } from "../src/session-graph";

function session(bpms: (number | null)[], targetBpm: number | null, duration = 10_000) {
  return {
    duration,
    targetBpm,
    bpmTimeSeries: bpms.map((bpm, i) => ({ timestamp: (i + 1) * 1000, bpm, confidence: 1 })),
  };
}

describe("saved session graph", () => {
  test("leaves room around the tempos that were played", () => {
    expect(graphRange(session([110, null, 114], null))).toMatchObject({ minBpm: 105, maxBpm: 119 });
  });

  test("keeps a target the band never reached in view", () => {
    expect(graphRange(session([110, 114], 130))).toMatchObject({ minBpm: 105, maxBpm: 135 });
  });

  test("centres on the target when no tempo was heard", () => {
    expect(graphRange(session([null, null], 100))).toMatchObject({ minBpm: 95, maxBpm: 105 });
  });

  test("shows ordinary tempos when there is neither a tempo nor a target", () => {
    expect(graphRange(session([null], null))).toMatchObject({ minBpm: 100, maxBpm: 140 });
  });

  test("covers the whole session, so every moment of the audio has a place", () => {
    expect(graphRange(session([110, 111], 110, 8_500))).toMatchObject({ endSeconds: 8.5 });
  });
});
