import { useState } from "react";
import { useSliderDrag } from "../hooks/useSliderDrag";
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
  const { targetBpm, setTarget, currentBpm, isSteady, isRecordingAudio } = useCurrentSession();
  // Opening this sets nothing: until a choice is made, the number is only where to start.
  const [number, setNumber] = useState(
    () => targetBpm ?? (isSteady && currentBpm !== null ? nearestTarget(currentBpm) : USUAL_BPM),
  );
  if (targetBpm !== null && targetBpm !== number) setNumber(targetBpm);

  const [taps, setTaps] = useState<number[]>([]);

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

  const slider = useSliderDrag({
    value: number,
    keySteps: KEY_STEPS,
    onStep: (step) => choose(number + step),
    onDrag(from, pixelsDown) {
      const bpm = nearestTarget(from - pixelsDown / PIXELS_PER_BPM);
      if (bpm !== number) choose(bpm);
    },
  });

  const hasTarget = targetBpm !== null;

  return (
    <>
      <div
        {...slider}
        className={styles.dial}
        aria-label="Target"
        aria-valuemin={LOWEST_TARGET}
        aria-valuemax={HIGHEST_TARGET}
        aria-valuenow={number}
        aria-valuetext={hasTarget ? `${number} BPM` : "No target"}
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
