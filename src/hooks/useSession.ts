import { useCallback, useEffect, useRef, useState } from "react";
import { useTempoAnalyzer } from "./useTempoAnalyzer";
import { useAudioRecorder } from "./useAudioRecorder";
import { saveSession } from "../services/db";
import type { BpmDataPoint, Session } from "../types";

export interface SessionMetadata {
  name: string;
  venue: string;
  genre: string;
  notes: string;
}

export interface UseSessionReturn {
  currentBpm: number | null;
  isStable: boolean;
  timeSeries: BpmDataPoint[];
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
  metadata: SessionMetadata;
  setMetadata: React.Dispatch<React.SetStateAction<SessionMetadata>>;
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
  const [metadata, setMetadata] = useState<SessionMetadata>({
    name: "",
    venue: "",
    genre: "",
    notes: "",
  });

  const startTimeRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sessionIdRef = useRef("");
  const recordAudioRef = useRef(false);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const metadataRef = useRef(metadata);
  useEffect(() => {
    metadataRef.current = metadata;
  }, [metadata]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
      if (wakeLockRef.current) {
        void wakeLockRef.current.release();
      }
    };
  }, []);

  const start = useCallback(
    async (recordAudio: boolean) => {
      sessionIdRef.current = crypto.randomUUID();
      recordAudioRef.current = recordAudio;
      startTimeRef.current = Date.now();
      setElapsed(0);

      setIsStarting(true);
      const stream = await startAnalyzer().finally(() => setIsStarting(false));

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
      timerRef.current = timer;

      // Request wake lock
      if ("wakeLock" in navigator) {
        try {
          const wakeLock = await navigator.wakeLock.request("screen");
          // The session may have ended, or another begun, while waiting.
          if (timerRef.current === timer) wakeLockRef.current = wakeLock;
          else await wakeLock.release();
        } catch {
          // Wake lock not available or denied — continue without it
        }
      }
    },
    [startAnalyzer, startRecording],
  );

  const stop = useCallback(async (): Promise<Session> => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    // Taken before the first await: a new session can begin while this one is
    // still closing, and from then on the refs belong to the new one.
    const md = metadataRef.current;
    const session: Session = {
      id: sessionIdRef.current,
      name: md.name || `Session ${new Date().toLocaleDateString()}`,
      venue: md.venue,
      genre: md.genre,
      notes: md.notes,
      createdAt: new Date(startTimeRef.current),
      duration: Date.now() - startTimeRef.current,
      bpmTimeSeries: getTimeSeries(),
      targetBpm,
    };

    // Not awaited, so the screen can sleep even if the audio never closes.
    void wakeLockRef.current?.release();
    wakeLockRef.current = null;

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
    isStable: bpm.isStable,
    timeSeries: bpm.timeSeries,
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
    metadata,
    setMetadata,
    start,
    stop,
  };
}
