import type { Session } from "./types";

const BPM_PADDING = 5;

export function graphRange({
  bpmTimeSeries,
  targetBpm,
  duration,
}: Pick<Session, "bpmTimeSeries" | "targetBpm" | "duration">) {
  const endSeconds = duration / 1000;
  const bpms = [...bpmTimeSeries.map((point) => point.bpm), targetBpm].filter(
    (bpm) => typeof bpm === "number",
  );
  if (bpms.length === 0) return { endSeconds, minBpm: 100, maxBpm: 140 };
  return {
    endSeconds,
    minBpm: Math.min(...bpms) - BPM_PADDING,
    maxBpm: Math.max(...bpms) + BPM_PADDING,
  };
}
