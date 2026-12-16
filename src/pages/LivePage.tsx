import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { beatInWords } from "../beat-status";
import type { NoticeContent } from "../components/Notice";
import PaperStrip from "../components/PaperStrip";
import PosterWord from "../components/PosterWord";
import Pulse from "../components/Pulse";
import TargetPicker from "../components/TargetPicker";
import TempoHistory from "../components/TempoHistory";
import { formatClock } from "../format-clock";
import { useMetronome } from "../hooks/useMetronome";
import { usePictureInPicture } from "../hooks/usePictureInPicture";
import { rememberedLiveView, rememberLiveView, type LiveView } from "../live-view";
import { microphoneProblem } from "../microphone-problem";
import { rememberedRecordingChoice } from "../recording-choice";
import { useCurrentSession } from "../session-context";
import styles from "./LivePage.module.css";

interface LivePageProps {
  /** Reports how a start or stop went, even if the page has been left by then. */
  onNotice: (notice: NoticeContent | null) => void;
  /** Says when a target is being set or the pulse runs. Leaving Live ends both. */
  onBusy: (isBusy: boolean) => void;
}

export default function LivePage({ onNotice, onBusy }: LivePageProps) {
  const session = useCurrentSession();
  const { update: updatePip, isActive: pipActive, ...pip } = usePictureInPicture();
  const [isPickingTarget, setIsPickingTarget] = useState(false);
  const [view, setView] = useState(rememberedLiveView);
  const switchRef = useRef<HTMLButtonElement>(null);

  const { isActive, isStarting, currentBpm, isSteady, audioLevel, targetBpm, setListensWhenHidden } =
    session;
  // These change with every piece of audio, so the window can tell when audio stops.
  useEffect(() => {
    updatePip({ isSessionActive: isActive, bpm: currentBpm, targetBpm, isSteady, audioLevel });
  }, [updatePip, isActive, currentBpm, targetBpm, isSteady, audioLevel]);

  useEffect(() => {
    setListensWhenHidden(pipActive);
    return () => setListensWhenHidden(false);
  }, [setListensWhenHidden, pipActive]);

  const { start, stop } = session;
  const handleStart = useCallback(async () => {
    onNotice(null);
    try {
      await start(rememberedRecordingChoice());
    } catch (err) {
      onNotice({ message: microphoneProblem(err), kind: "problem" });
    }
  }, [start, onNotice]);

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

  const switchTo = (next: LiveView) => {
    rememberLiveView(next);
    // At once, so the keyboard can move from the button that goes to the one that comes.
    flushSync(() => setView(next));
    switchRef.current?.focus();
  };
  const isPaper = view === "paper";

  const { status, drift } = beatInWords({ bpm: currentBpm, isSteady, targetBpm });
  const metronome = useMetronome({
    targetBpm,
    isListening: isActive || isStarting,
    isSteady: isActive && isSteady,
  });

  const isBusy = isPickingTarget || metronome.isPulsing;
  useEffect(() => {
    onBusy(isBusy);
    return () => onBusy(false);
  }, [onBusy, isBusy]);

  return (
    <div className={styles.live}>
      <Pulse bpm={metronome.isPulsing ? targetBpm : null} speaker={metronome.speaker} />
      {isPickingTarget ? (
        <TargetPicker />
      ) : (
        <>
          {isActive ? (
            <div className={`${styles.tempo} ${isPaper ? styles.overPaper : ""}`}>
              <p>
                <PosterWord isOutlined={!isSteady}>
                  {currentBpm === null ? "Play" : String(Math.round(currentBpm))}
                </PosterWord>
                {currentBpm !== null && <span className="visually-hidden">BPM</span>}
              </p>
              {isPaper && (
                <button
                  ref={switchRef}
                  type="button"
                  className={styles.switch}
                  aria-label="Show the big number"
                  onClick={() => switchTo("number")}
                />
              )}
            </div>
          ) : (
            <button type="button" className={styles.start} onClick={handleStart} disabled={isStarting}>
              <PosterWord isOutlined={isStarting}>Start</PosterWord>
            </button>
          )}

          <div className={isActive ? styles.line : styles.waiting}>
            <p role="status">
              {isActive && <span className={isSteady ? "visually-hidden" : undefined}>{status}</span>}{" "}
              {drift && <span>{drift}</span>}
              {isStarting && "Waiting for the microphone"}
            </p>
            {session.isRecordingAudio && <span className={styles.recording}>Recording</span>}
          </div>

          {isActive && (
            <div className={styles.history}>
              {isPaper ? (
                <PaperStrip
                  series={session.recentSeries}
                  at={session.recentSeries.at(-1)?.timestamp ?? 0}
                  targetBpm={targetBpm}
                />
              ) : (
                <>
                  <TempoHistory series={session.recentSeries} targetBpm={targetBpm} />
                  <button
                    ref={switchRef}
                    type="button"
                    className={styles.switch}
                    aria-label="Show the paper strip"
                    onClick={() => switchTo("paper")}
                  />
                </>
              )}
            </div>
          )}
        </>
      )}

      <div className={styles.foot}>
        <button
          type="button"
          className={`poster-button ${isPickingTarget ? "poster-button-solid" : ""}`}
          onClick={() => setIsPickingTarget(!isPickingTarget)}
        >
          {isPickingTarget ? "Done" : targetBpm === null ? "Set a target" : `Target ${targetBpm}`}
        </button>
        {/* During a session there is only room for this beside the target. */}
        {targetBpm !== null && (isPickingTarget || !isActive) && (
          <button
            type="button"
            className={`poster-button ${metronome.isPulsing ? "poster-button-solid" : ""}`}
            aria-pressed={metronome.isPulsing}
            onClick={metronome.togglePulse}
          >
            Pulse
          </button>
        )}
        {metronome.canClick && (
          <button
            type="button"
            className={`poster-button ${metronome.speaker ? "poster-button-solid" : ""}`}
            aria-pressed={metronome.speaker !== null}
            onClick={metronome.toggleClicks}
          >
            Clicks
          </button>
        )}
        {isPickingTarget && targetBpm !== null && (
          <button
            type="button"
            className={`poster-button ${styles.end}`}
            onClick={() => session.setTarget(null)}
          >
            Clear
          </button>
        )}
        {isActive && !isPickingTarget && pip.isSupported && (
          <button type="button" className="poster-button" onClick={pip.toggle}>
            {pipActive ? "Close window" : "Float BPM"}
          </button>
        )}
        {isActive && !isPickingTarget && (
          <button
            type="button"
            className={`poster-button poster-button-solid ${styles.end}`}
            onClick={handleStop}
            disabled={session.isStopping}
          >
            Stop
          </button>
        )}
      </div>
    </div>
  );
}
