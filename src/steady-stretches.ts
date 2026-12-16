import type { BpmDataPoint } from "./types";

/** Readings come once a second, so a longer wait means the app was asleep. */
export const LONGEST_WAIT_MS = 3000;

export interface SteadyPoint {
  timestamp: number;
  bpm: number;
}

/** Splits a session's readings where the beat stopped, leaving out guesses, so breaks draw as gaps. */
export function steadyStretches(series: BpmDataPoint[]): SteadyPoint[][] {
  const stretches: SteadyPoint[][] = [];
  let last: BpmDataPoint | null = null;
  for (const point of series) {
    const { timestamp, bpm, isSettling } = point;
    if (bpm === null || isSettling) {
      last = null;
      continue;
    }
    if (!last || timestamp - last.timestamp > LONGEST_WAIT_MS) stretches.push([]);
    stretches.at(-1)!.push({ timestamp, bpm });
    last = point;
  }
  return stretches;
}
