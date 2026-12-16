import { useEffect, useState } from "react";

interface MetronomeOptions {
  targetBpm: number | null;
  /** A session has the microphone open, or is asking for it. */
  isListening: boolean;
  /** A session is reading a steady tempo. */
  isSteady: boolean;
}

/**
 * The silent metronome's switches. The pulse needs a target, and hands over to
 * the band at the next steady tempo. Clicks need the pulse, and never sound
 * while a session listens. Neither comes back by itself.
 */
export function useMetronome({ targetBpm, isListening, isSteady }: MetronomeOptions) {
  const [isPulsing, setIsPulsing] = useState(false);
  /** Where the clicks play, while they are on. */
  const [speaker, setSpeaker] = useState<AudioContext | null>(null);

  // Only a change to steady counts, so the pulse can be started for the next tune.
  const [wasSteady, setWasSteady] = useState(isSteady);
  if (isSteady !== wasSteady) setWasSteady(isSteady);
  const isHandedOver = isSteady && !wasSteady;

  if (isPulsing && (targetBpm === null || isHandedOver)) setIsPulsing(false);
  if (speaker && (!isPulsing || isListening)) setSpeaker(null);

  // Closing it also drops the clicks already lined up.
  useEffect(() => {
    if (speaker) return () => void speaker.close();
  }, [speaker]);

  useEffect(() => {
    const stopIfHidden = () => {
      if (document.hidden) setIsPulsing(false);
    };
    document.addEventListener("visibilitychange", stopIfHidden);
    return () => document.removeEventListener("visibilitychange", stopIfHidden);
  }, []);

  return {
    isPulsing,
    speaker,
    canClick: isPulsing && !isListening,
    togglePulse: () => setIsPulsing(!isPulsing),
    toggleClicks: () => setSpeaker(speaker ? null : new AudioContext()),
  };
}
