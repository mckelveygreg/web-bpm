import { steadyStretches } from "./steady-stretches";
import type { BpmDataPoint } from "./types";

export const TRACE_WIDTH = 100;
export const TRACE_HEIGHT = 24;
/** Keeps small changes looking small. */
const LEAST_BPM_SHOWN = 24;
/** Keeps the line's thickness in sight. */
const EDGE = 2;

/** A whole session's tempo as one small line, higher when faster, with gaps for breaks. */
export function tempoTrace(series: BpmDataPoint[]): string {
  const stretches = steadyStretches(series);
  const bpms = stretches.flat().map(({ bpm }) => bpm);
  const lowest = bpms.reduce((a, b) => Math.min(a, b), Infinity);
  const highest = bpms.reduce((a, b) => Math.max(a, b), -Infinity);
  const middle = (lowest + highest) / 2;
  const bpmShown = Math.max(LEAST_BPM_SHOWN, highest - lowest);
  const end = series.at(-1)?.timestamp || 1;

  return stretches
    .map((points) => {
      // One place for each step across, so that hours draw as quickly as minutes.
      const columns = new Map<number, number[]>();
      for (const { timestamp, bpm } of points) {
        const x = Math.round((timestamp / end) * TRACE_WIDTH);
        columns.set(x, [...(columns.get(x) ?? []), bpm]);
      }
      const places = Array.from(columns, ([x, inColumn]) => {
        const bpm = inColumn.reduce((a, b) => a + b) / inColumn.length;
        const y = TRACE_HEIGHT / 2 - ((bpm - middle) / bpmShown) * (TRACE_HEIGHT - 2 * EDGE);
        return `${x} ${y.toFixed(1)}`;
      });
      // Starts with a line to itself, so that a single reading is a dot.
      return `M${places[0]}L${places.join("L")}`;
    })
    .join("");
}
