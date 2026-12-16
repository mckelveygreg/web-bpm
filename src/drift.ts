export interface Drift {
  amount: string;
  /** Like "3 ahead". */
  words: string;
  label: "ahead" | "behind" | "on target";
  color: string;
}

/**
 * How far the band is from the target, in whole BPM. A difference of 1 reads as
 * on target, because the tracker itself is off by about 1 on average.
 */
export function driftFrom(bpm: number | null, targetBpm: number | null): Drift | null {
  if (bpm === null || targetBpm === null) return null;
  const distance = Math.round(Math.abs(bpm - targetBpm));
  if (distance <= 1) return { amount: "✓", words: "On target", label: "on target", color: "#4caf50" };
  if (bpm > targetBpm) return { amount: `+${distance}`, words: `${distance} ahead`, label: "ahead", color: "#ff9800" };
  return { amount: `−${distance}`, words: `${distance} behind`, label: "behind", color: "#4fc3f7" };
}
