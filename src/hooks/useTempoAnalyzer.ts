import { useCallback, useEffect, useRef, useState } from "react";
import { createTempoTracker, type TempoReading, type TempoTracker } from "../tempo-tracker";
import type { BpmDataPoint } from "../types";
import audioTapUrl from "./audio-tap-worklet.js?url&no-inline";

const LOCKED_CONFIDENCE = 0.5;
const SERIES_INTERVAL_MS = 1000;
const MAX_SERIES_POINTS = 3 * 60 * 60; // three hours at one point a second
const LEVEL_SMOOTHING = 0.6;

/** Browsers tune the mic for speech by default, which smears or removes music. */
const MUSIC_MICROPHONE: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
};

const CANCELLED = "Session start was cancelled";
const NO_READING: TempoReading = { bpm: null, confidence: 0 };

function loudness(samples: Float32Array): number {
  const energy = samples.reduce((sum, v) => sum + v * v, 0);
  return Math.min(1, Math.sqrt(energy / samples.length) * 2);
}

export function useTempoAnalyzer() {
  const [reading, setReading] = useState<TempoReading>(NO_READING);
  const [timeSeries, setTimeSeries] = useState<BpmDataPoint[]>([]);
  const [isActive, setIsActive] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);

  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  /** Changes on every disconnect, so a start still waiting can tell it was cancelled. */
  const connectionRef = useRef(0);
  const trackerRef = useRef<TempoTracker | null>(null);
  const timeSeriesRef = useRef<BpmDataPoint[]>([]);

  const disconnect = useCallback(async () => {
    connectionRef.current++;
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    streamRef.current = null;
    trackerRef.current = null;
    const ctx = audioContextRef.current;
    audioContextRef.current = null;
    await ctx?.close();
  }, []);

  useEffect(() => () => void disconnect(), [disconnect]);

  const start = useCallback(
    async (targetBpm: number): Promise<MediaStream> => {
      const connection = connectionRef.current;
      const wasCancelled = () => connection !== connectionRef.current;

      const stream = await navigator.mediaDevices.getUserMedia({ audio: MUSIC_MICROPHONE });
      if (wasCancelled()) {
        // The page was left while the permission prompt was open.
        for (const track of stream.getTracks()) track.stop();
        throw new Error(CANCELLED);
      }
      streamRef.current = stream;

      try {
        const ctx = new AudioContext();
        audioContextRef.current = ctx;
        await ctx.resume();
        await ctx.audioWorklet.addModule(audioTapUrl);
        if (wasCancelled()) throw new Error(CANCELLED);

        const newTracker = () => createTempoTracker({ sampleRate: ctx.sampleRate, targetBpm });
        trackerRef.current = newTracker();
        // Audio stops while the app is in the background. Beats from before
        // and after that gap don't line up, so begin again.
        ctx.onstatechange = () => {
          if (ctx.state === "running") trackerRef.current = newTracker();
        };

        const startedAt = Date.now();
        let lastPointAt = 0;
        let level = 0;
        timeSeriesRef.current = [];
        setTimeSeries([]);
        setReading(NO_READING);

        const tap = new AudioWorkletNode(ctx, "audio-tap", { numberOfOutputs: 0 });
        tap.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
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
            },
          ];
          setTimeSeries(timeSeriesRef.current);
        };
        ctx.createMediaStreamSource(stream).connect(tap);
      } catch (err) {
        await disconnect();
        throw err;
      }

      setIsActive(true);
      return stream;
    },
    [disconnect],
  );

  const stop = useCallback(async () => {
    await disconnect();
    setIsActive(false);
    setAudioLevel(0);
    setReading(NO_READING);
  }, [disconnect]);

  useEffect(() => {
    if (!isActive) return;
    const handler = () => {
      const ctx = audioContextRef.current;
      void (document.hidden ? ctx?.suspend() : ctx?.resume());
    };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, [isActive]);

  const getTimeSeries = useCallback(() => timeSeriesRef.current, []);

  return {
    currentBpm: reading.bpm,
    isStable: reading.confidence > LOCKED_CONFIDENCE,
    timeSeries,
    isActive,
    audioLevel,
    start,
    stop,
    getTimeSeries,
  };
}
