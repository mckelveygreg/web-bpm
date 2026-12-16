import { createTempoTracker, type TempoReading } from "../../src/tempo-tracker";

const WORKLET_BLOCK = 128;

export type TimedReading = TempoReading & { seconds: number };

/** Every reading the tracker gives for `audio`, fed in blocks the size a worklet delivers. */
export function listen(audio: Float32Array, sampleRate: number, targetBpm: number): TimedReading[] {
  const tracker = createTempoTracker({ sampleRate, targetBpm });
  const readings: TimedReading[] = [];
  for (let end = WORKLET_BLOCK; end <= audio.length; end += WORKLET_BLOCK) {
    const reading = tracker.push(audio.subarray(end - WORKLET_BLOCK, end));
    if (reading) readings.push({ ...reading, seconds: end / sampleRate });
  }
  return readings;
}
