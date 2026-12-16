import { useCallback, useEffect, useRef, useState } from "react";
import { createTempoTracker, NO_READING, type TempoReading, type TempoTracker } from "../tempo-tracker";
import { rememberedTarget, rememberTarget } from "../target";
import { openMicrophone, type Microphone } from "../microphone";
import type { BpmDataPoint } from "../types";
import audioTapUrl from "./audio-tap-worklet.js?url&no-inline";

const SERIES_INTERVAL_MS = 1000;
/** More than the three minutes of history shown, at no more than one point a second. */
const RECENT_POINTS = 200;
const LEVEL_SMOOTHING = 0.6;

const CANCELLED = "Session start was cancelled";

function loudness(samples: Float32Array): number {
  const energy = samples.reduce((sum, v) => sum + v * v, 0);
  return Math.min(1, Math.sqrt(energy / samples.length) * 2);
}

export function useTempoAnalyzer() {
  const [reading, setReading] = useState<TempoReading>(NO_READING);
  const [recentSeries, setRecentSeries] = useState<BpmDataPoint[]>([]);
  const [isActive, setIsActive] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  /** Keep listening while the app is hidden, because its floating window is open. */
  const [listensWhenHidden, setListensWhenHidden] = useState(false);

  const [targetBpm, setTargetBpm] = useState(rememberedTarget);
  /** The target now, for audio that arrives between renders. */
  const targetBpmRef = useRef(targetBpm);

  const audioContextRef = useRef<AudioContext | null>(null);
  const microphoneRef = useRef<Microphone | null>(null);
  const trackerRef = useRef<TempoTracker | null>(null);
  /** All of the session. It is added to in place, so a long session costs no more each second. */
  const timeSeriesRef = useRef<BpmDataPoint[]>([]);

  const disconnect = useCallback(async () => {
    microphoneRef.current?.close();
    microphoneRef.current = null;
    trackerRef.current = null;
    const ctx = audioContextRef.current;
    audioContextRef.current = null;
    await ctx?.close();
  }, []);

  useEffect(() => () => void disconnect(), [disconnect]);

  /** Works at any time. A running session keeps its microphone and the sound heard so far. */
  const setTarget = useCallback((bpm: number | null) => {
    targetBpmRef.current = bpm;
    trackerRef.current?.setTarget(bpm);
    rememberTarget(bpm);
    setTargetBpm(bpm);
  }, []);

  /** Forgets what was heard, and reads nothing until there is enough new sound. */
  const listenAfresh = useCallback(() => {
    const ctx = audioContextRef.current;
    if (!ctx) return;
    const { sampleRate } = ctx;
    trackerRef.current = createTempoTracker({ sampleRate, targetBpm: targetBpmRef.current });
    setReading(NO_READING);
  }, []);

  /** Takes the place of any start before it, which is closed. */
  const start = useCallback(
    async (): Promise<MediaStream> => {
      // Opened before the last one closes, so that both share one permission prompt.
      const microphone = openMicrophone();
      void disconnect();
      microphoneRef.current = microphone;
      const stopIfCancelled = () => {
        if (microphoneRef.current !== microphone) throw new Error(CANCELLED);
      };

      try {
        const stream = await microphone.stream;
        stopIfCancelled();
        const ctx = new AudioContext();
        audioContextRef.current = ctx;
        await ctx.resume();
        await ctx.audioWorklet.addModule(audioTapUrl);
        stopIfCancelled();

        // A stopped context can still send events, when a newer one may be running.
        const isCurrent = () => audioContextRef.current === ctx;
        listenAfresh();
        // Audio stops while the app is in the background. Beats from before
        // and after that gap don't line up, so begin again.
        ctx.onstatechange = () => {
          if (isCurrent()) listenAfresh();
        };

        const startedAt = Date.now();
        let lastPointAt = 0;
        let level = 0;
        timeSeriesRef.current = [];
        setRecentSeries([]);

        const tap = new AudioWorkletNode(ctx, "audio-tap", { numberOfOutputs: 0 });
        tap.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
          // After a stop, silence keeps arriving until the context has closed.
          if (!isCurrent()) return;

          level = LEVEL_SMOOTHING * level + (1 - LEVEL_SMOOTHING) * loudness(data);
          setAudioLevel(level);

          const next = trackerRef.current?.push(data);
          if (!next) return;
          setReading(next);

          const now = Date.now();
          if (now - lastPointAt < SERIES_INTERVAL_MS) return;
          lastPointAt = now;
          timeSeriesRef.current.push({
            timestamp: now - startedAt,
            bpm: next.bpm && Math.round(next.bpm * 10) / 10,
            confidence: next.confidence,
            ...(next.bpm !== null && !next.isSteady && { isSettling: true }),
            targetBpm: targetBpmRef.current,
          });
          setRecentSeries(timeSeriesRef.current.slice(-RECENT_POINTS));
        };
        ctx.createMediaStreamSource(stream).connect(tap);

        setIsActive(true);
        return stream;
      } catch (err) {
        // After a cancel, what is connected now may belong to a newer start.
        if (microphoneRef.current === microphone) {
          setIsActive(false);
          await disconnect();
        }
        throw err;
      }
    },
    [disconnect, listenAfresh],
  );

  const stop = useCallback(async () => {
    setIsActive(false);
    setAudioLevel(0);
    setReading(NO_READING);
    // Last, because a new start can begin while this is still closing.
    await disconnect();
  }, [disconnect]);

  useEffect(() => {
    if (!isActive) return;
    const handler = () => {
      const ctx = audioContextRef.current;
      if (!document.hidden || listensWhenHidden) {
        void ctx?.resume();
        return;
      }
      void ctx?.suspend();
      // At once, because the audio can take a while to stop, and to come back.
      listenAfresh();
    };
    // Closing the floating window can happen while the app is hidden.
    handler();
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, [isActive, listensWhenHidden, listenAfresh]);

  /** Every reading up to now. */
  const getTimeSeries = useCallback(() => timeSeriesRef.current.slice(), []);

  return {
    currentBpm: reading.bpm,
    isSteady: reading.isSteady,
    recentSeries,
    isActive,
    audioLevel,
    targetBpm,
    setTarget,
    start,
    stop,
    getTimeSeries,
    setListensWhenHidden,
  };
}
