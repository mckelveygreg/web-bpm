import { useEffect, useRef } from "react";
import styles from "./Pulse.module.css";

const FASTEST_FULL_SCREEN_BPM = 180;
/** More than three full-screen flashes a second can trigger seizures. The 1 is for rounding. */
const SHORTEST_FLASH_GAP_MS = 60_000 / FASTEST_FULL_SCREEN_BPM - 1;
/** A flash later than this, on a busy phone, would be off the beat and crowd the next one. */
const LATEST_FLASH_MS = 50;
const FADE_PER_BEAT = 4.5;
const SCREEN_STRENGTH = 0.75;
const DOT_REST = 0.15;
/** Clicks are lined up this far ahead, so that a late frame doesn't delay one. */
const CLICK_AHEAD_MS = 100;
const CLICK_SECONDS = 0.05;

function click(speaker: AudioContext, time: number) {
  const osc = speaker.createOscillator();
  const gain = speaker.createGain();
  osc.frequency.value = 1000;
  gain.gain.setValueAtTime(0.3, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + CLICK_SECONDS);
  osc.connect(gain).connect(speaker.destination);
  osc.start(time);
  osc.stop(time + CLICK_SECONDS);
}

interface PulseProps {
  /** The tempo to pulse at, or null to stop. */
  bpm: number | null;
  /** Where to play a click on every beat, or null for silence. */
  speaker: AudioContext | null;
}

/**
 * Pulses the whole screen, and a dot, on every beat. It stays mounted while
 * stopped, because stopping and starting quickly must not add flashes.
 */
export default function Pulse({ bpm, speaker }: PulseProps) {
  const screenRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const lastScreenFlashRef = useRef(-Infinity);
  const bpmRef = useRef(bpm);
  const speakerRef = useRef(speaker);
  useEffect(() => {
    bpmRef.current = bpm;
    speakerRef.current = speaker;
  }, [bpm, speaker]);

  const isRunning = bpm !== null;
  useEffect(() => {
    if (!isRunning) return;
    const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let interval = 60_000 / bpmRef.current!;
    let nextBeat = performance.now();
    let beat = nextBeat;
    /** Set at each beat, so that one fade never brightens again when the tempo changes. */
    let fade = interval;
    let fillsScreen = false;
    let hasLinedUpClick = false;
    let frame = 0;

    const draw = () => {
      const now = performance.now();
      const bpmNow = bpmRef.current ?? 60_000 / interval;

      // A new tempo keeps the place in the beat, so a drag doesn't restart it.
      nextBeat = now + ((nextBeat - now) * (60_000 / bpmNow)) / interval;
      interval = 60_000 / bpmNow;

      const mayFillScreen = bpmNow <= FASTEST_FULL_SCREEN_BPM && !lessMotion.matches;
      if (now >= nextBeat) {
        while (now >= nextBeat) {
          beat = nextBeat;
          nextBeat += interval;
        }
        hasLinedUpClick = false;
        fade = interval;
        fillsScreen =
          mayFillScreen &&
          now - beat < LATEST_FLASH_MS &&
          beat - lastScreenFlashRef.current >= SHORTEST_FLASH_GAP_MS;
        if (fillsScreen) lastScreenFlashRef.current = beat;
      }
      // Once off, it waits for a beat: crossing the limit back and forth must not flash.
      fillsScreen &&= mayFillScreen;

      const speaker = speakerRef.current;
      const untilNextBeat = nextBeat - now;
      // The clock of a speaker still warming up stands still, so its clicks would bunch up.
      if (speaker?.state === "running" && !hasLinedUpClick && untilNextBeat < CLICK_AHEAD_MS) {
        click(speaker, speaker.currentTime + untilNextBeat / 1000);
        hasLinedUpClick = true;
      }

      const strength = Math.exp((-FADE_PER_BEAT * (now - beat)) / fade);
      screenRef.current!.style.opacity = (fillsScreen ? strength * SCREEN_STRENGTH : 0).toFixed(3);
      dotRef.current!.style.opacity = (DOT_REST + strength * (1 - DOT_REST)).toFixed(3);
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [isRunning]);

  if (!isRunning) return null;
  return (
    <div aria-hidden>
      <div ref={screenRef} className={styles.screen} data-testid="pulse-screen" />
      <span ref={dotRef} className={styles.dot} data-testid="pulse-dot" />
    </div>
  );
}
