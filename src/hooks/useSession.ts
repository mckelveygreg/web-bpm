import { useCallback, useEffect, useRef, useState } from "react";
import { useTempoAnalyzer } from "./useTempoAnalyzer";
import { useAudioRecorder } from "./useAudioRecorder";
import { keepScreenOn } from "../keep-screen-on";
import { saveSession } from "../services/db";
import type { BpmDataPoint, Session } from "../types";

export interface UseSessionReturn {
  currentBpm: number | null;
  /** False while settling, and without a tempo. */
  isSteady: boolean;
  /** The last few minutes of readings, for drawing. The session saves them all. */
  recentSeries: BpmDataPoint[];
  isStarting: boolean;
  /** Stop was pressed and the recording is still finishing. */
  isStopping: boolean;
  /** A stopped session isn't on the device yet. Another may already be running. */
  isSaving: boolean;
  isActive: boolean;
  audioLevel: number;
  /** Remembered on the device. Null when there is none. */
  targetBpm: number | null;
  /** Sets, changes or clears the target at any time, without interrupting a session. */
  setTarget: (bpm: number | null) => void;
  setListensWhenHidden: (listens: boolean) => void;
  elapsed: number;
  isRecordingAudio: boolean;
  start: (recordAudio: boolean) => Promise<void>;
  stop: () => Promise<Session>;
}

/** Creates a session. Only SessionProvider calls this; pages use `useCurrentSession`. */
export function useSession(): UseSessionReturn {
  const bpm = useTempoAnalyzer();
  const recorder = useAudioRecorder();
  const { start: startAnalyzer, stop: stopAnalyzer, getTimeSeries, targetBpm, setTarget } = bpm;
  const { startRecording, stopRecording } = recorder;

  const [isStarting, setIsStarting] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [unsavedCount, setUnsavedCount] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  const startTimeRef = useRef(0);
  const sessionIdRef = useRef("");
  const recordAudioRef = useRef(false);
  /** Stops the running session's clock, and lets the screen sleep. */
  const endRunningRef = useRef(() => {});

  useEffect(() => () => endRunningRef.current(), []);

  const start = useCallback(
    async (recordAudio: boolean) => {
      const id = crypto.randomUUID();
      sessionIdRef.current = id;
      recordAudioRef.current = recordAudio;
      setElapsed(0);

      setIsStarting(true);
      const stream = await startAnalyzer().finally(() => {
        // A start that was replaced leaves the newer one waiting.
        if (sessionIdRef.current === id) setIsStarting(false);
      });
      endRunningRef.current();
      // Not before, because the permission prompt can wait for a long time.
      startTimeRef.current = Date.now();

      if (recordAudio) {
        try {
          startRecording(stream);
        } catch {
          // This browser can't record — the tempo is still worth having
        }
      }

      const timer = setInterval(() => {
        setElapsed(Date.now() - startTimeRef.current);
      }, 500);
      const letScreenSleep = keepScreenOn();
      endRunningRef.current = () => {
        clearInterval(timer);
        letScreenSleep();
        endRunningRef.current = () => {};
      };
    },
    [startAnalyzer, startRecording],
  );

  const stop = useCallback(async (): Promise<Session> => {
    endRunningRef.current();

    // Taken before the first await: a new session can begin while this one is
    // still closing, and from then on the refs belong to the new one.
    const session: Session = {
      id: sessionIdRef.current,
      name: `Session ${new Date().toLocaleDateString()}`,
      venue: "",
      genre: "",
      notes: "",
      createdAt: new Date(startTimeRef.current),
      duration: Date.now() - startTimeRef.current,
      bpmTimeSeries: getTimeSeries(),
      targetBpm,
    };

    setUnsavedCount((count) => count + 1);
    try {
      // Await the audio blob before stopping the BPM analyzer (which kills
      // the stream). MediaRecorder needs the stream alive to flush final data.
      if (recordAudioRef.current) {
        // A second stop would close the audio, and let a new session begin, too early.
        setIsStopping(true);
        const blob = await stopRecording().finally(() => setIsStopping(false));
        session.audioBlob = blob ?? undefined;
      }

      await stopAnalyzer();
      await saveSession(session);
      return session;
    } finally {
      setUnsavedCount((count) => count - 1);
    }
  }, [stopAnalyzer, getTimeSeries, stopRecording, targetBpm]);

  return {
    currentBpm: bpm.currentBpm,
    isSteady: bpm.isSteady,
    recentSeries: bpm.recentSeries,
    isStarting,
    isStopping,
    isSaving: unsavedCount > 0,
    isActive: bpm.isActive,
    audioLevel: bpm.audioLevel,
    targetBpm,
    setTarget,
    setListensWhenHidden: bpm.setListensWhenHidden,
    elapsed,
    isRecordingAudio: recorder.isRecording,
    start,
    stop,
  };
}
