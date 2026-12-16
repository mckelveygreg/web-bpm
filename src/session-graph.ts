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
  if (bpms.length === 0) return { endSeconds, yMin: 100, yMax: 140 };
  return {
    endSeconds,
    yMin: Math.min(...bpms) - BPM_PADDING,
    yMax: Math.max(...bpms) + BPM_PADDING,
  };
}
