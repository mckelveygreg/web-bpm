import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatClock } from "../format-clock";
import { useAudioPlayback } from "../hooks/useAudioPlayback";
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
  const dragRef = useRef<{ pointerId: number; fromY: number; fromAt: number } | null>(null);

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

  const startDrag = (e: PointerEvent) => {
    if (dragRef.current || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { pointerId: e.pointerId, fromY: e.clientY, fromAt: at };
    setHeldAt(at);
  };
  const placeUnder = (e: PointerEvent): number | null => {
    const drag = dragRef.current;
    if (drag?.pointerId !== e.pointerId) return null;
    const msPerPixel = (SECONDS_SHOWN * 1000) / (e.currentTarget.clientHeight - RULER_HEIGHT);
    return within(drag.fromAt + (e.clientY - drag.fromY) * msPerPixel);
  };
  const moveDrag = (e: PointerEvent) => {
    const place = placeUnder(e);
    if (place !== null) setHeldAt(place);
  };
  const endDrag = (e: PointerEvent) => {
    if (dragRef.current?.pointerId !== e.pointerId) return;
    const { fromAt } = dragRef.current;
    dragRef.current = null;
    setHeldAt(null);
    // A touch that didn't move the paper leaves the audio alone.
    if (heldAt !== null && heldAt !== fromAt) audio.seek(heldAt / 1000);
  };

  const handleKey = (e: KeyboardEvent) => {
    const step = KEY_STEPS[e.key];
    if (step === undefined) return;
    e.preventDefault();
    audio.seek(within(at + step * 1000) / 1000);
  };

  const inWords = [
    formatClock(at),
    penBpm === null ? "no steady tempo" : `${Math.round(penBpm)} BPM`,
    targetBpm !== null && `target ${targetBpm}`,
  ];

  return (
    <>
      <div
        className={styles.strip}
        role="slider"
        tabIndex={0}
        aria-label="Moment"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={Math.floor(end / 1000)}
        aria-valuenow={Math.floor(at / 1000)}
        aria-valuetext={inWords.filter(Boolean).join(", ")}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={handleKey}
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
