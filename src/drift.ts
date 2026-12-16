export interface Drift {
  amount: string;
  label: "ahead" | "behind" | "on target";
  color: string;
}

/**
 * How far the band is from the target, in whole BPM. A difference of 1 reads as
 * on target, because the tracker itself is off by about 1 on average.
 */
export function drift(bpm: number | null, targetBpm: number | null): Drift | null {
  if (bpm === null || targetBpm === null) return null;
  const difference = Math.round(bpm - targetBpm);
  if (Math.abs(difference) <= 1) return { amount: "✓", label: "on target", color: "#4caf50" };
  if (difference > 0) return { amount: `+${difference}`, label: "ahead", color: "#ff9800" };
  return { amount: `−${-difference}`, label: "behind", color: "#4fc3f7" };
}
