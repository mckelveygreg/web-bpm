import { useCallback, useEffect, useRef, useState } from "react";
import { createTempoTracker, NO_READING, type TempoReading, type TempoTracker } from "../tempo-tracker";
import { rememberedTarget, rememberTarget } from "../target";
import { openMicrophone, type Microphone } from "../microphone";
import type { BpmDataPoint } from "../types";
import audioTapUrl from "./audio-tap-worklet.js?url&no-inline";

const SERIES_INTERVAL_MS = 1000;
const MAX_SERIES_POINTS = 3 * 60 * 60; // three hours at one point a second
const LEVEL_SMOOTHING = 0.6;

const CANCELLED = "Session start was cancelled";

function loudness(samples: Float32Array): number {
  const energy = samples.reduce((sum, v) => sum + v * v, 0);
  return Math.min(1, Math.sqrt(energy / samples.length) * 2);
}

export function useTempoAnalyzer() {
  const [reading, setReading] = useState<TempoReading>(NO_READING);
  const [timeSeries, setTimeSeries] = useState<BpmDataPoint[]>([]);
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

  const start = useCallback(
    async (): Promise<MediaStream> => {
      const microphone = openMicrophone();
      microphoneRef.current = microphone;

      try {
        const stream = await microphone.stream;
        const ctx = new AudioContext();
        audioContextRef.current = ctx;
        await ctx.resume();
        await ctx.audioWorklet.addModule(audioTapUrl);
        if (microphoneRef.current !== microphone) throw new Error(CANCELLED);

        // A stopped context can still send events, when a newer one may be running.
        const isCurrent = () => audioContextRef.current === ctx;
        const newTracker = () =>
          createTempoTracker({ sampleRate: ctx.sampleRate, targetBpm: targetBpmRef.current });
        trackerRef.current = newTracker();
        // Audio stops while the app is in the background. Beats from before
        // and after that gap don't line up, so begin again.
        ctx.onstatechange = () => {
          if (isCurrent() && ctx.state === "running") trackerRef.current = newTracker();
        };

        const startedAt = Date.now();
        let lastPointAt = 0;
        let level = 0;
        timeSeriesRef.current = [];
        setTimeSeries([]);
        setReading(NO_READING);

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
          timeSeriesRef.current = [
            ...timeSeriesRef.current.slice(1 - MAX_SERIES_POINTS),
            {
              timestamp: now - startedAt,
              bpm: next.bpm && Math.round(next.bpm * 10) / 10,
              confidence: next.confidence,
              ...(next.bpm !== null && !next.isSteady && { isSettling: true }),
              targetBpm: targetBpmRef.current,
            },
          ];
          setTimeSeries(timeSeriesRef.current);
        };
        ctx.createMediaStreamSource(stream).connect(tap);

        setIsActive(true);
        return stream;
      } catch (err) {
        // After a cancel, what is connected now may belong to a newer start.
        if (microphoneRef.current === microphone) await disconnect();
        throw err;
      }
    },
    [disconnect],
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
      void (document.hidden && !listensWhenHidden ? ctx?.suspend() : ctx?.resume());
    };
    // Closing the floating window can happen while the app is hidden.
    handler();
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, [isActive, listensWhenHidden]);

  const getTimeSeries = useCallback(() => timeSeriesRef.current, []);

  return {
    currentBpm: reading.bpm,
    isStable: reading.isSteady,
    timeSeries,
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
