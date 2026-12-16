import { useCallback, useEffect, useRef, useState } from "react";
import { openMicrophone, type Microphone } from "../microphone";
import { createTuner, READINGS_PER_SECOND, type TunerReading } from "../utils/tuner";

/** Share of the old level kept at each reading, so it depends on the reading rate. */
const LEVEL_SMOOTHING = 0.5;

export function usePitchDetector() {
  const [reading, setReading] = useState<TunerReading | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [isActive, setIsActive] = useState(false);

  const audioContextRef = useRef<AudioContext | null>(null);
  const microphoneRef = useRef<Microphone | null>(null);
  const timerRef = useRef(0);

  const disconnect = useCallback(async () => {
    window.clearInterval(timerRef.current);

    microphoneRef.current?.close();
    microphoneRef.current = null;
    const ctx = audioContextRef.current;
    audioContextRef.current = null;
    await ctx?.close();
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
    if (microphoneRef.current) return;
    const microphone = openMicrophone();
    microphoneRef.current = microphone;

    try {
      const ctx = new AudioContext();
      audioContextRef.current = ctx;
      const stream = await microphone.stream;
      await ctx.resume();
      if (microphoneRef.current !== microphone) return;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 8192;
      ctx.createMediaStreamSource(stream).connect(analyser);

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
    } catch (err) {
      // Leaving the page closes the microphone, which isn't a failure to report.
      if (microphoneRef.current !== microphone) return;
      await disconnect();
      throw err;
    }
  }, [disconnect]);

  const stop = useCallback(async () => {
    setIsActive(false);
    setReading(null);
    setAudioLevel(0);
    // Last, because a new start can begin while this is still closing.
    await disconnect();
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
