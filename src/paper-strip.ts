import { median } from "./median";
import { LONGEST_WAIT_MS, steadyStretches, type SteadyPoint } from "./steady-stretches";
import type { BpmDataPoint } from "./types";

/** The paper's height in time, below the ruler. */
export const SECONDS_SHOWN = 150;
export const RULER_HEIGHT = 46;

/** The middle of blank paper with no target. */
const ANY_TEMPO = 120;

interface PaperView {
  /** The moment under the pen, in ms from the start of the session. */
  at: number;
  secondsBehind: number;
  secondsAhead: number;
  /** For readings that don't say their target, and for before the first one. */
  sessionTargetBpm: number | null;
}

export interface Paper {
  /** The tempo line, broken where the beat stopped or was a guess. */
  stretches: SteadyPoint[][];
  /** Each target, and when it was set. */
  targets: { bpm: number; from: number; to: number }[];
  /** The target under the pen. */
  targetBpm: number | null;
  /** The tempo at the centre of the paper. */
  middle: number;
  /** The tempo under the pen, or null unless it is steady. */
  penBpm: number | null;
}

/** How many readings come before this time. The readings are in order. */
function countBefore(series: BpmDataPoint[], time: number): number {
  let low = 0;
  let high = series.length;
  while (low < high) {
    const half = (low + high) >> 1;
    if (series[half]!.timestamp < time) low = half + 1;
    else high = half;
  }
  return low;
}

/** The part of a session's paper in sight. The work doesn't grow with the session. */
export function paperAt(series: BpmDataPoint[], view: PaperView): Paper {
  const { at, secondsBehind, secondsAhead, sessionTargetBpm } = view;
  // One reading past each edge, so the line runs off the paper.
  const inSight = series.slice(
    Math.max(0, countBefore(series, at - secondsBehind * 1000) - 1),
    countBefore(series, at + secondsAhead * 1000) + 1,
  );
  const targetOf = ({ targetBpm }: BpmDataPoint) =>
    targetBpm === undefined ? sessionTargetBpm : targetBpm;

  const targets: Paper["targets"] = [];
  let last: BpmDataPoint | null = null;
  for (const point of inSight) {
    const bpm = targetOf(point);
    if (last && targetOf(last) !== null) targets.at(-1)!.to = point.timestamp;
    if (bpm !== null && (!last || targetOf(last) !== bpm)) {
      targets.push({ bpm, from: point.timestamp, to: point.timestamp });
    }
    last = point;
  }

  const stretches = steadyStretches(inSight);
  const tune = stretches.findLast((points) => points[0]!.timestamp <= at) ?? stretches[0] ?? [];
  const now = inSight.findLast(({ timestamp }) => timestamp <= at);
  const isPenDown = now && !now.isSettling && at - now.timestamp <= LONGEST_WAIT_MS;
  const targetBpm = now ? targetOf(now) : sessionTargetBpm;

  return {
    stretches,
    targets,
    targetBpm,
    middle: targetBpm ?? median(tune.map(({ bpm }) => bpm)) ?? ANY_TEMPO,
    penBpm: isPenDown ? now.bpm : null,
  };
}
