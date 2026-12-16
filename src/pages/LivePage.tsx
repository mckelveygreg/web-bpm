import { useCallback, useEffect, useState } from "react";
import { beatStatus } from "../beat-status";
import type { NoticeContent } from "../components/Notice";
import PosterWord from "../components/PosterWord";
import TempoHistory from "../components/TempoHistory";
import { formatClock } from "../format-clock";
import { usePictureInPicture } from "../hooks/usePictureInPicture";
import { microphoneProblem } from "../microphone-problem";
import { useCurrentSession } from "../session-context";
import styles from "./LivePage.module.css";

interface LivePageProps {
  /** Reports how a start or stop went, even if the page has been left by then. */
  onNotice: (notice: NoticeContent | null) => void;
}

function rememberedTarget(): number | null {
  const stored = localStorage.getItem("targetBpm");
  return stored ? parseInt(stored, 10) : null;
}

export default function LivePage({ onNotice }: LivePageProps) {
  const session = useCurrentSession();
  const { update: updatePip, isActive: pipActive, ...pip } = usePictureInPicture();
  const [targetBpm] = useState(rememberedTarget);

  const { isActive, isStarting, currentBpm, isStable, audioLevel, setListensWhenHidden } = session;
  // These change with every piece of audio, so the window can tell when audio stops.
  useEffect(() => {
    updatePip({ isSessionActive: isActive, bpm: currentBpm, targetBpm, isStable, audioLevel });
  }, [updatePip, isActive, currentBpm, targetBpm, isStable, audioLevel]);

  useEffect(() => {
    setListensWhenHidden(pipActive);
    return () => setListensWhenHidden(false);
  }, [setListensWhenHidden, pipActive]);

  const { start, stop } = session;
  const handleStart = useCallback(async () => {
    onNotice(null);
    try {
      await start(true, targetBpm);
    } catch (err) {
      onNotice({ message: microphoneProblem(err), kind: "problem" });
    }
  }, [start, targetBpm, onNotice]);

  const handleStop = useCallback(async () => {
    // Shown at once, so that a second tap on Stop lands here and not on Start.
    onNotice({ message: "Saving the session", kind: "progress" });
    try {
      const saved = await stop();
      onNotice({ message: `Session saved, ${formatClock(saved.duration)}`, kind: "success" });
    } catch {
      onNotice({
        message: "Session not saved. This device may be out of space.",
        kind: "problem",
      });
    }
  }, [stop, onNotice]);

  const status = beatStatus(currentBpm, isStable).label;
  const isSteady = status === "Steady";

  return (
    <div className={styles.live}>
      {isActive ? (
        <p className={styles.tempo}>
          <PosterWord isOutlined={!isSteady}>
            {currentBpm === null ? "Play" : String(Math.round(currentBpm))}
          </PosterWord>
          {currentBpm !== null && <span className="visually-hidden">BPM</span>}
        </p>
      ) : (
        <button type="button" className={styles.start} onClick={handleStart} disabled={isStarting}>
          <PosterWord isOutlined={isStarting}>Start</PosterWord>
        </button>
      )}

      <div className={isActive ? styles.line : styles.waiting}>
        <p role="status">
          {isActive && <span className={isSteady ? "visually-hidden" : undefined}>{status}</span>}
          {isStarting && "Waiting for the microphone"}
        </p>
        {session.isRecordingAudio && <span className={styles.recording}>Recording</span>}
      </div>

      {isActive && (
        <>
          <div className={styles.history}>
            <TempoHistory series={session.timeSeries} />
          </div>
          <div className={styles.foot}>
            {pip.isSupported && (
              <button type="button" className="poster-button" onClick={pip.toggle}>
                {pipActive ? "Close window" : "Float BPM"}
              </button>
            )}
            <button
              type="button"
              className={`poster-button poster-button-solid ${styles.stop}`}
              onClick={handleStop}
              disabled={session.isStopping}
            >
              Stop
            </button>
          </div>
        </>
      )}
    </div>
  );
}
