import { useCallback, useEffect, useRef, useState } from "react";
import type { Accidental } from "../utils/tuner";

// Natural note frequencies in octave 4
const NATURAL_HZ = {
  C: 261.63,
  D: 293.66,
  E: 329.63,
  F: 349.23,
  G: 392.0,
  A: 440.0,
  B: 493.88,
} as const;

export type Letter = keyof typeof NATURAL_HZ;
export const LETTERS = Object.keys(NATURAL_HZ) as Letter[];

const SEMITONE = Math.pow(2, 1 / 12);
const TONE_FADE = 0.05; // seconds
// Leaves slack after the fade, so closing never cuts it short.
const TONE_CLOSE_DELAY_MS = TONE_FADE * 1000 + 150;

function toneHz(letter: Letter, accidental: Accidental | null): number {
  if (accidental === "♯") return NATURAL_HZ[letter] * SEMITONE;
  if (accidental === "♭") return NATURAL_HZ[letter] / SEMITONE;
  return NATURAL_HZ[letter];
}

/** One held tone at a time. It stops when the component unmounts. */
export function useReferenceTone() {
  const [playing, setPlaying] = useState<Letter | null>(null);
  const [accidental, setAccidental] = useState<Accidental | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const toneRef = useRef<{ osc: OscillatorNode; gain: GainNode } | null>(null);

  const stop = useCallback(() => {
    const tone = toneRef.current;
    toneRef.current = null;
    if (tone) {
      const now = ctxRef.current!.currentTime;
      tone.gain.gain.cancelScheduledValues(now);
      tone.gain.gain.setValueAtTime(tone.gain.gain.value, now);
      tone.gain.gain.linearRampToValueAtTime(0, now + TONE_FADE);
      tone.osc.stop(now + TONE_FADE);
    }
    setPlaying(null);
  }, []);

  useEffect(() => {
    return () => {
      stop();
      const ctx = ctxRef.current;
      ctxRef.current = null;
      if (ctx) setTimeout(() => void ctx.close(), TONE_CLOSE_DELAY_MS);
    };
  }, [stop]);

  /** Plays a note in place of any other, or stops it if it is the one playing. */
  const toggle = useCallback(
    (letter: Letter) => {
      stop();
      if (playing === letter) return;

      ctxRef.current ??= new AudioContext();
      const ctx = ctxRef.current;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = toneHz(letter, accidental);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.3, ctx.currentTime + TONE_FADE);

      osc.connect(gain).connect(ctx.destination);
      osc.start();
      toneRef.current = { osc, gain };
      setPlaying(letter);
    },
    [playing, accidental, stop],
  );

  /** Retunes the tone if one is playing. */
  const changeAccidental = useCallback(
    (next: Accidental | null) => {
      setAccidental(next);
      if (toneRef.current && playing) toneRef.current.osc.frequency.value = toneHz(playing, next);
    },
    [playing],
  );

  return { playing, accidental, toggle, changeAccidental };
}
