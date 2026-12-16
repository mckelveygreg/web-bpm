import { createTempoTracker, type TempoReading } from "../../src/tempo-tracker";

/** Matches the chunks audio-tap-worklet.js sends. */
const CHUNK_SAMPLES = 2048;

export type TimedReading = TempoReading & { seconds: number };

/** Every reading the tracker gives for `audio`, fed in as the app does. */
export function listen(
  audio: Float32Array,
  sampleRate: number,
  targetBpm: number | null = null,
): TimedReading[] {
  const tracker = createTempoTracker({ sampleRate, targetBpm });
  const readings: TimedReading[] = [];
  for (let end = CHUNK_SAMPLES; end <= audio.length; end += CHUNK_SAMPLES) {
    const reading = tracker.push(audio.subarray(end - CHUNK_SAMPLES, end));
    if (reading) readings.push({ ...reading, seconds: end / sampleRate });
  }
  return readings;
}
