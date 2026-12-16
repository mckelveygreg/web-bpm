import { useCallback, useEffect, useRef, useState } from "react";
import { openMicrophone, type Microphone } from "../microphone";
import { microphoneProblem } from "../microphone-problem";
import { createTuner, READINGS_PER_SECOND, type TunerReading } from "../utils/tuner";

/**
 * Readings missed after a pause: time for the app's own tone to fade, cross the
 * speaker and microphone, and leave the window of sound being read.
 */
const MISSED_AFTER_PAUSE = READINGS_PER_SECOND / 2;

type Detector =
  | { state: "opening" | "listening"; problem: null }
  | { state: "failed"; problem: string };

/**
 * Listens for as long as the component is mounted. While paused it keeps the
 * microphone but reads nothing.
 */
export function usePitchDetector(isPaused: boolean) {
  const [detector, setDetector] = useState<Detector>({ state: "opening", problem: null });
  const [reading, setReading] = useState<TunerReading | null>(null);
  const [attempt, setAttempt] = useState(0);

  const isPausedRef = useRef(isPaused);
  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  // Everything opened belongs to one run of this effect, so a slow start can't touch a later one.
  useEffect(() => {
    let isClosed = false;
    let microphone: Microphone | undefined;
    let ctx: AudioContext | undefined;
    let timer = 0;

    const followVisibility = () => {
      if (document.hidden) void ctx?.suspend();
      else void ctx?.resume();
    };

    const close = () => {
      if (isClosed) return;
      isClosed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", followVisibility);
      microphone?.close();
      void ctx?.close();
    };

    const fail = (error: unknown) => {
      // Leaving closes the microphone, which isn't a failure to report.
      if (isClosed) return;
      close();
      setReading(null);
      setDetector({ state: "failed", problem: microphoneProblem(error) });
    };

    const listen = async () => {
      microphone = openMicrophone();
      ctx = new AudioContext();
      const stream = await microphone.stream;
      await ctx.resume();
      if (isClosed) return;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 8192;
      ctx.createMediaStreamSource(stream).connect(analyser);

      const samples = new Float32Array(analyser.fftSize);
      const { sampleRate } = ctx;
      let tuner = createTuner(analyser.fftSize, sampleRate);
      let toMiss = 0;

      timer = window.setInterval(() => {
        if (!stream.active) {
          fail(new Error("The microphone stopped. Check that it is connected, then try again."));
          return;
        }
        if (document.hidden) return;
        if (isPausedRef.current) {
          toMiss = MISSED_AFTER_PAUSE;
          setReading(null);
          return;
        }
        if (toMiss > 0) {
          toMiss--;
          // A new one, because the old one still remembers the note from before.
          if (toMiss === 0) tuner = createTuner(analyser.fftSize, sampleRate);
          return;
        }
        analyser.getFloatTimeDomainData(samples);
        setReading(tuner.read(samples));
      }, 1000 / READINGS_PER_SECOND);
      document.addEventListener("visibilitychange", followVisibility);
      setDetector({ state: "listening", problem: null });
    };

    listen().catch(fail);
    return close;
  }, [attempt]);

  const retry = useCallback(() => {
    setDetector({ state: "opening", problem: null });
    setAttempt((n) => n + 1);
  }, []);

  return { ...detector, reading: isPaused ? null : reading, retry };
}
