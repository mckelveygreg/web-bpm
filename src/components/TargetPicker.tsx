import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useCurrentSession } from "../session-context";
import { addTap, HIGHEST_TARGET, LOWEST_TARGET, nearestTarget, tappedBpm } from "../target";
import PosterWord from "./PosterWord";
import styles from "./TargetPicker.module.css";

const PIXELS_PER_BPM = 9;
/** Where to start from without a target or a steady tempo. */
const USUAL_BPM = 120;

const KEY_STEPS: Record<string, number> = {
  ArrowUp: 1,
  ArrowRight: 1,
  ArrowDown: -1,
  ArrowLeft: -1,
  PageUp: 10,
  PageDown: -10,
};

/** Chooses the target by tapping along, dragging, or plus and minus. */
export default function TargetPicker() {
  const { targetBpm, setTarget, currentBpm, isStable, isRecordingAudio } = useCurrentSession();
  // Opening this sets nothing: until a choice is made, the number is only where to start.
  const [number, setNumber] = useState(
    () => targetBpm ?? (isStable && currentBpm !== null ? nearestTarget(currentBpm) : USUAL_BPM),
  );
  if (targetBpm !== null && targetBpm !== number) setNumber(targetBpm);

  const [taps, setTaps] = useState<number[]>([]);
  const dragRef = useRef<{ pointerId: number; fromY: number; fromBpm: number } | null>(null);

  const choose = (bpm: number) => {
    setTaps([]);
    setTarget(nearestTarget(bpm));
  };

  const tap = () => {
    const next = addTap(taps, performance.now());
    setTaps(next);
    const bpm = tappedBpm(next);
    if (bpm !== null) setTarget(nearestTarget(bpm));
  };

  const startDrag = (e: PointerEvent) => {
    if (dragRef.current || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { pointerId: e.pointerId, fromY: e.clientY, fromBpm: number };
  };
  const moveDrag = (e: PointerEvent) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== e.pointerId) return;
    const bpm = nearestTarget(drag.fromBpm + (drag.fromY - e.clientY) / PIXELS_PER_BPM);
    if (bpm !== number) choose(bpm);
  };
  const endDrag = (e: PointerEvent) => {
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
  };

  const handleKey = (e: KeyboardEvent) => {
    const step = KEY_STEPS[e.key];
    if (step === undefined) return;
    e.preventDefault();
    choose(number + step);
  };

  const hasTarget = targetBpm !== null;

  return (
    <>
      <div
        className={styles.dial}
        role="slider"
        tabIndex={0}
        aria-label="Target"
        aria-orientation="vertical"
        aria-valuemin={LOWEST_TARGET}
        aria-valuemax={HIGHEST_TARGET}
        aria-valuenow={number}
        aria-valuetext={hasTarget ? `${number} BPM` : "No target"}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={handleKey}
      >
        <PosterWord isOutlined={!hasTarget}>{String(number)}</PosterWord>
      </div>

      <div className={styles.line}>
        <p role="status">
          {taps.length === 1 ? (
            "Keep tapping"
          ) : hasTarget ? (
            <>
              Target<span className="visually-hidden"> {number} BPM</span>
            </>
          ) : (
            "No target"
          )}
        </p>
        {isRecordingAudio && <span className={styles.recording}>Recording</span>}
      </div>

      <div className={styles.keys}>
        <button
          type="button"
          className={`poster-button ${styles.key}`}
          aria-label="Slower"
          onClick={() => choose(number - 1)}
        >
          −
        </button>
        <button type="button" className={`poster-button poster-button-solid ${styles.tap}`} onClick={tap}>
          Tap along
        </button>
        <button
          type="button"
          className={`poster-button ${styles.key}`}
          aria-label="Faster"
          onClick={() => choose(number + 1)}
        >
          +
        </button>
      </div>
    </>
  );
}
