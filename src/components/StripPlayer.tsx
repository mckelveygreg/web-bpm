import { useState } from "react";
import { formatClock } from "../format-clock";
import { useAudioPlayback } from "../hooks/useAudioPlayback";
import { useSliderDrag } from "../hooks/useSliderDrag";
import { paperAt, RULER_HEIGHT, SECONDS_SHOWN } from "../paper-strip";
import type { Session } from "../types";
import PaperStrip from "./PaperStrip";
import styles from "./StripPlayer.module.css";

/** Leaves more room for what comes next than for what has been. */
const SECONDS_AHEAD = 95;

/** In seconds. The paper is newest at the top, so up is later. */
const KEY_STEPS: Record<string, number> = {
  ArrowUp: 5,
  ArrowRight: 5,
  ArrowDown: -5,
  ArrowLeft: -5,
  PageUp: 60,
  PageDown: -60,
  Home: -Infinity,
  End: Infinity,
};

/** A saved session's paper strip. Dragging it moves the audio, if there is any. */
export default function StripPlayer({ session }: { session: Session }) {
  const { bpmTimeSeries: series, audioBlob } = session;
  const audio = useAudioPlayback(audioBlob);
  // While the paper is held it stays with the finger, and the audio moves on letting go.
  const [heldAt, setHeldAt] = useState<number | null>(null);

  const paperEnd = series.at(-1)?.timestamp ?? session.duration;
  const end = Math.max(paperEnd, (audio.duration ?? 0) * 1000);
  const within = (ms: number) => Math.min(end, Math.max(0, ms));
  const at = within(heldAt ?? audio.position * 1000);

  // The session's target is the last one it had, so before any reading the first one's is nearer.
  const firstTarget = series[0]?.targetBpm;
  const startingTarget = firstTarget === undefined ? session.targetBpm : firstTarget;
  const { penBpm, targetBpm } = paperAt(series, {
    at,
    secondsBehind: 0,
    secondsAhead: 0,
    sessionTargetBpm: startingTarget,
  });

  const slider = useSliderDrag({
    value: at,
    keySteps: KEY_STEPS,
    onStep: (step) => audio.seek(within(at + step * 1000) / 1000),
    onGrab: () => setHeldAt(at),
    onDrag(from, pixelsDown, { clientHeight }) {
      const msPerPixel = (SECONDS_SHOWN * 1000) / (clientHeight - RULER_HEIGHT);
      setHeldAt(within(from + pixelsDown * msPerPixel));
    },
    onLetGo(from) {
      setHeldAt(null);
      // A touch that didn't move the paper leaves the audio alone.
      if (heldAt !== null && heldAt !== from) audio.seek(heldAt / 1000);
    },
  });

  const inWords = [
    formatClock(at),
    penBpm === null ? "no steady tempo" : `${Math.round(penBpm)} BPM`,
    targetBpm !== null && `target ${targetBpm}`,
  ];

  return (
    <>
      <div
        {...slider}
        className={styles.strip}
        aria-label="Moment"
        aria-valuemin={0}
        aria-valuemax={Math.floor(end / 1000)}
        aria-valuenow={Math.floor(at / 1000)}
        aria-valuetext={inWords.filter(Boolean).join(", ")}
      >
        <PaperStrip series={series} at={at} targetBpm={startingTarget} secondsAhead={SECONDS_AHEAD} />
      </div>

      <div className={styles.foot}>
        {audioBlob && !audio.hasFailed && (
          <button
            type="button"
            className={`poster-button poster-button-solid ${styles.play}`}
            onClick={audio.togglePlay}
          >
            {audio.isPlaying ? "Pause" : "Play"}
          </button>
        )}
        <span className={styles.clock}>
          {formatClock(at)} of {formatClock(end)}
        </span>
        {audio.hasFailed && <span role="status">Audio won't play</span>}
        {targetBpm !== null && <span className={styles.target}>Target {targetBpm}</span>}
      </div>
    </>
  );
}
