import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { listen } from "../support/listen";
import { findRecordings, loadRecordings } from "./recordings";

const recordings = loadRecordings(findRecordings(resolve(import.meta.dirname, "../..")));

/** Nobody sets the target exactly right, so score a few misses too. */
const TARGET_OFFSETS = [-0.1, -0.05, 0, 0.05, 0.1];
const aroundTempo = (bpm: number) => TARGET_OFFSETS.map((offset) => Math.round(bpm * (1 + offset)));

describe("accuracy on real recordings", () => {
  it.each([
    ["with a target", aroundTempo],
    ["without a target", () => [null]],
  ])("averages within 1 BPM, with 95%% of readings within 3 BPM, %s", (_, targetsFor) => {
    expect(recordings.length, "no recordings found in recordings/wav").toBeGreaterThan(0);

    const rows = recordings.map(({ name, audio, sampleRate, medianBpm, trueBpmAt }) => {
      const readings = targetsFor(medianBpm).flatMap((targetBpm) =>
        listen(audio, sampleRate, targetBpm),
      );
      const errors = readings.flatMap(({ bpm, seconds }) => {
        const truth = trueBpmAt(seconds);
        return truth === null || bpm === null ? [] : [Math.abs(bpm - truth)];
      });
      const silent = readings.filter((r) => r.bpm === null).length;
      return { name, errors, silent, total: readings.length };
    });
    const overall = {
      name: "ALL",
      errors: rows.flatMap((row) => row.errors),
      silent: rows.reduce((sum, row) => sum + row.silent, 0),
      total: rows.reduce((sum, row) => sum + row.total, 0),
    };
    const averageError = ({ errors }: typeof overall) =>
      errors.reduce((a, b) => a + b, 0) / errors.length;
    const withinThree = ({ errors }: typeof overall) =>
      errors.filter((e) => e <= 3).length / errors.length;
    console.table(
      [...rows, overall].map((row) => ({
        name: row.name,
        "average error (BPM)": averageError(row).toFixed(2),
        "within 3 BPM": `${(withinThree(row) * 100).toFixed(1)}%`,
        "no beat heard": `${((row.silent / row.total) * 100).toFixed(1)}%`,
      })),
    );

    expect(averageError(overall)).toBeLessThanOrEqual(1);
    expect(withinThree(overall)).toBeGreaterThanOrEqual(0.95);
    expect(overall.silent / overall.total).toBeLessThanOrEqual(0.05);
  });
});
