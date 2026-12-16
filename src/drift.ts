/**
 * How far the band is from the target, in whole BPM: "3 ahead", "2 behind" or
 * "On target". A difference of 1 reads as on target, because the tracker itself
 * is off by about 1 on average. Null without a tempo or a target.
 */
export function driftInWords(bpm: number | null, targetBpm: number | null): string | null {
  if (bpm === null || targetBpm === null) return null;
  const distance = Math.round(Math.abs(bpm - targetBpm));
  if (distance <= 1) return "On target";
  return `${distance} ${bpm > targetBpm ? "ahead" : "behind"}`;
}
