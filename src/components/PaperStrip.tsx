import { memo } from "react";
import { paperAt, RULER_HEIGHT, SECONDS_SHOWN } from "../paper-strip";
import type { BpmDataPoint } from "../types";
import styles from "./PaperStrip.module.css";

const BPM_SHOWN = 22;
/** Keeps a tempo off the scale in sight at the edge. */
const EDGE = 0.3;

/** A tempo's place across the paper, for drawings that slide with the middle. */
const across = (bpm: number) => `${(bpm / BPM_SHOWN) * 100}%`;

function wholeNumbers(from: number, to: number, step = 1): number[] {
  const first = Math.ceil(from / step) * step;
  return Array.from({ length: Math.max(0, Math.floor((to - first) / step) + 1) }, (_, i) => first + i * step);
}

interface PaperStripProps {
  series: BpmDataPoint[];
  /** The moment under the pen, in ms from the start of the session. Change it to wind the paper. */
  at: number;
  /** The session's target, for readings that don't say their own. */
  targetBpm: number | null;
  /** How much of the paper in sight comes after the pen, for a session that is over. */
  secondsAhead?: number;
}

/**
 * A session's tempo drawn down the paper, newest at the top, leaning right when
 * faster. Drawn in seconds and BPM, so it fits any size without measuring.
 */
export default memo(function PaperStrip({ series, at, targetBpm, secondsAhead = 0 }: PaperStripProps) {
  const secondsBehind = SECONDS_SHOWN - secondsAhead;
  const paper = paperAt(series, { at, secondsBehind, secondsAhead, sessionTargetBpm: targetBpm });

  const { middle, penBpm } = paper;
  const left = middle - BPM_SHOWN / 2;
  const slide = { transform: `translateX(${(-left / BPM_SHOWN) * 100}%)` };
  const onPaper = (bpm: number) =>
    Math.min(left + BPM_SHOWN - EDGE, Math.max(left + EDGE, bpm));

  const down = (time: number) => secondsAhead + (at - time) / 1000;
  const downPercent = (time: number) => `${(down(time) / SECONDS_SHOWN) * 100}%`;
  const line = paper.stretches
    .map((points) => {
      const places = points.map(
        ({ timestamp, bpm }) => `${onPaper(bpm).toFixed(2)} ${down(timestamp).toFixed(2)}`,
      );
      // Starts with a line to itself, so that a single reading is a dot.
      return `M${places[0]}L${places.join("L")}`;
    })
    .join("");

  const tempos = wholeNumbers(left - 1, left + BPM_SHOWN + 1);
  const times = wholeNumbers(
    Math.max(0, at / 1000 - secondsBehind),
    Math.min(at / 1000 + secondsAhead, (series.at(-1)?.timestamp ?? 0) / 1000),
    10,
  );
  const minutes = times.filter((seconds) => seconds > 0 && seconds % 60 === 0);

  return (
    <div
      className={styles.strip}
      role="img"
      aria-label={`Paper strip of the tempo${paper.targetBpm === null ? "" : `, target ${paper.targetBpm}`}`}
    >
      <svg className={styles.ruler} height={RULER_HEIGHT}>
        <g className={styles.slide} style={slide}>
          {tempos.map((bpm) => (
            <line
              key={bpm}
              x1={across(bpm)}
              x2={across(bpm)}
              y1={bpm % 5 ? 37 : 30}
              y2={RULER_HEIGHT}
              data-strong={bpm % 5 === 0 || undefined}
            />
          ))}
          {tempos
            .filter((bpm) => bpm % 5 === 0)
            .map((bpm) => (
              <text key={bpm} x={across(bpm)} y={22} textAnchor="middle">
                {bpm}
              </text>
            ))}
        </g>
      </svg>

      <svg className={styles.paper}>
        <svg viewBox={`0 0 ${BPM_SHOWN} ${SECONDS_SHOWN}`} preserveAspectRatio="none">
          <g className={styles.slide} style={slide}>
            {paper.targets.map(({ bpm, from, to }) => (
              <rect
                key={from}
                className={styles.target}
                x={bpm - 1}
                width={2}
                y={down(to)}
                height={(to - from) / 1000}
              />
            ))}
            {tempos.map((bpm) => (
              <line key={bpm} x1={bpm} x2={bpm} y2={SECONDS_SHOWN} data-strong={bpm % 5 === 0 || undefined} />
            ))}
            {paper.targets.flatMap(({ bpm, from, to }) =>
              [bpm - 1, bpm + 1].map((edge) => (
                <line
                  key={`${from} ${edge}`}
                  className={styles.targetEdge}
                  x1={edge}
                  x2={edge}
                  y1={down(to)}
                  y2={down(from)}
                />
              )),
            )}
          </g>
          {times.map((seconds) => (
            <line
              key={seconds}
              x2={BPM_SHOWN}
              y1={down(seconds * 1000)}
              y2={down(seconds * 1000)}
              data-strong={seconds % 60 === 0 || undefined}
            />
          ))}
          <g className={styles.slide} style={slide}>
            <path className={styles.tempo} d={line} />
          </g>
        </svg>
        {minutes.map((seconds) => (
          <text key={seconds} x={8} y={downPercent(seconds * 1000)} dy={26}>
            {seconds / 60} min
          </text>
        ))}
        <line className={styles.pen} x2="100%" y1={downPercent(at)} y2={downPercent(at)} />
        {penBpm !== null && (
          <g className={styles.slide} style={slide}>
            <svg className={styles.nib} x={across(onPaper(penBpm))} y={downPercent(at)}>
              <path d="M-11-17h22L0 5Z" />
            </svg>
          </g>
        )}
      </svg>
    </div>
  );
});
