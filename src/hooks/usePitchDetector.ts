import { useCallback, useEffect, useRef, useState } from "react";
import { createTuner, READINGS_PER_SECOND, type TunerReading } from "../utils/tuner";

/** Share of the old level kept at each reading, so it depends on the reading rate. */
const LEVEL_SMOOTHING = 0.5;

export function usePitchDetector() {
  const [reading, setReading] = useState<TunerReading | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [isActive, setIsActive] = useState(false);

  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef(0);

  const disconnect = useCallback(async () => {
    window.clearInterval(timerRef.current);

    sourceRef.current?.disconnect();
    sourceRef.current = null;
    analyserRef.current?.disconnect();
    analyserRef.current = null;

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    await audioContextRef.current?.close();
    audioContextRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      void disconnect();
    };
  }, [disconnect]);

  // Suspend/resume when app is backgrounded
  useEffect(() => {
    const handler = () => {
      const ctx = audioContextRef.current;
      if (!ctx || !isActive) return;
      if (document.hidden) {
        void ctx.suspend();
      } else {
        void ctx.resume();
      }
    };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, [isActive]);

  const start = useCallback(async () => {
    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContext();
    }
    const ctx = audioContextRef.current;

    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    streamRef.current = stream;

    const source = ctx.createMediaStreamSource(stream);
    sourceRef.current = source;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 8192;
    analyserRef.current = analyser;
    source.connect(analyser);

    const samples = new Float32Array(analyser.fftSize);
    const tuner = createTuner(analyser.fftSize, ctx.sampleRate);
    let smoothedLevel = 0;

    timerRef.current = window.setInterval(() => {
      if (document.hidden) return;
      analyser.getFloatTimeDomainData(samples);

      let sum = 0;
      for (const sample of samples) sum += sample * sample;
      const scaled = Math.min(1, Math.sqrt(sum / samples.length) * 2);
      smoothedLevel =
        LEVEL_SMOOTHING * smoothedLevel + (1 - LEVEL_SMOOTHING) * scaled;
      setAudioLevel(smoothedLevel);

      setReading(tuner.read(samples));
    }, 1000 / READINGS_PER_SECOND);
    setIsActive(true);
  }, []);

  const stop = useCallback(async () => {
    await disconnect();
    setIsActive(false);
    setReading(null);
    setAudioLevel(0);
  }, [disconnect]);

  return {
    note: reading?.note ?? null,
    octave: reading?.octave ?? null,
    frequency: reading?.frequency ?? null,
    cents: reading?.cents ?? 0,
    audioLevel,
    isActive,
    start,
    stop,
  };
}
