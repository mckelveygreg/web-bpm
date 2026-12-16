import { createTempoTracker, type TempoReading } from "../../src/tempo-tracker";

/** Matches the chunks audio-tap-worklet.js sends. */
const CHUNK_SAMPLES = 2048;

export type TimedReading = TempoReading & { seconds: number };

/**
 * Every reading the tracker gives for `audio`, fed in as the app does. Give the
 * target as a function of the time in seconds to change it partway.
 */
export function listen(
  audio: Float32Array,
  sampleRate: number,
  target: number | null | ((seconds: number) => number | null) = null,
): TimedReading[] {
  const targetAt = typeof target === "function" ? target : () => target;
  let targetBpm = targetAt(0);
  const tracker = createTempoTracker({ sampleRate, targetBpm });
  const readings: TimedReading[] = [];
  for (let end = CHUNK_SAMPLES; end <= audio.length; end += CHUNK_SAMPLES) {
    const nextTarget = targetAt((end - CHUNK_SAMPLES) / sampleRate);
    if (nextTarget !== targetBpm) tracker.setTarget(nextTarget);
    targetBpm = nextTarget;
    const reading = tracker.push(audio.subarray(end - CHUNK_SAMPLES, end));
    if (reading) readings.push({ ...reading, seconds: end / sampleRate });
  }
  return readings;
}
