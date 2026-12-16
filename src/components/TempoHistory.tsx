import { useMemo } from "react";
import { steadyStretches } from "../steady-stretches";
import type { BpmDataPoint } from "../types";
import styles from "./TempoHistory.module.css";

const SECONDS_SHOWN = 180;
/** From the bottom edge to the top; the middle is the target, or else the median tempo. */
const BPM_SHOWN = 24;
/** Keeps a tempo off the scale in sight at the edge. */
const EDGE = 0.4;

function median(values: number[]): number {
  return values.toSorted((a, b) => a - b)[values.length >> 1] ?? 0;
}

/** Filled shapes, one unit per second across and one per BPM down. */
function silhouette(series: BpmDataPoint[], targetBpm: number | null): string {
  const now = series.at(-1)?.timestamp ?? 0;
  const stretches = steadyStretches(
    series.filter(({ timestamp }) => now - timestamp <= SECONDS_SHOWN * 1000),
  );
  const middle = targetBpm ?? median(stretches.flat().map(({ bpm }) => bpm));
  return stretches
    .map((points) => {
      const line = points.map(({ timestamp, bpm }) => {
        const x = SECONDS_SHOWN - (now - timestamp) / 1000;
        const y = BPM_SHOWN / 2 - (bpm - middle);
        return { x: x.toFixed(2), y: Math.min(BPM_SHOWN - EDGE, Math.max(EDGE, y)).toFixed(2) };
      });
      const top = line.map(({ x, y }) => `L${x} ${y}`).join("");
      return `M${line[0]!.x} ${BPM_SHOWN}${top}L${line.at(-1)!.x} ${BPM_SHOWN}Z`;
    })
    .join("");
}

interface TempoHistoryProps {
  series: BpmDataPoint[];
  /** Marked across the middle. */
  targetBpm: number | null;
}

/** The last few minutes of tempo, higher when faster. */
export default function TempoHistory({ series, targetBpm }: TempoHistoryProps) {
  const path = useMemo(() => silhouette(series, targetBpm), [series, targetBpm]);

  return (
    <svg
      className={styles.history}
      role="img"
      aria-label={`Tempo over the last 3 minutes${targetBpm === null ? "" : `, target ${targetBpm}`}`}
      viewBox={`0 0 ${SECONDS_SHOWN} ${BPM_SHOWN}`}
      preserveAspectRatio="none"
    >
      <path d={path} fill="currentColor" />
      {targetBpm !== null && (
        <line className={styles.target} x2={SECONDS_SHOWN} y1={BPM_SHOWN / 2} y2={BPM_SHOWN / 2} />
      )}
    </svg>
  );
}
