import { createOnsetEnvelope } from "./onset-envelope";

/** Longer is steadier, shorter reacts faster: 8 s shows half of a tempo change in about 4 s. */
const WINDOW_SECONDS = 8;
/** Enough for a rough first tempo; the window then grows to full length. */
const FIRST_READING_SECONDS = 4;
/** Tempos this far either side of the target are reported. */
const SEARCH_RANGE = 0.15;
/**
 * Tempos this far out are compared too. A tempo outside the range also fits a
 * false one inside it (90 looks a bit like 135), but fits its true value better.
 */
const COMPARE_RANGE = 0.4;
const BPM_STEP = 0.5;
const READING_INTERVAL_SECONDS = 0.2;
/** The beat, the boom-chuck halves and the sixteenth notes all pulse at multiples of the tempo. */
const PULSES_PER_BEAT = [1, 2, 4];
/**
 * Regularity is the share of attack energy that falls on the pulse. On real
 * recordings music sits around 0.4 and noise stays under 0.1.
 */
const NO_BEAT_REGULARITY = 0.1;
const FULL_CONFIDENCE_REGULARITY = 0.4;

export interface TempoReading {
  /** Null when no regular beat can be heard. */
  bpm: number | null;
  /** 0 to 1: how regular the beat is. */
  confidence: number;
}

export interface TempoTracker {
  /** Feed mono audio of any length; returns a reading about five times a second. */
  push: (samples: Float32Array) => TempoReading | null;
}

interface TempoTrackerOptions {
  sampleRate: number;
  /** The tempo being aimed for; the search covers 15% either side. */
  targetBpm: number;
}

export function createTempoTracker({ sampleRate, targetBpm }: TempoTrackerOptions): TempoTracker {
  const onsets = createOnsetEnvelope(sampleRate);
  const fps = onsets.framesPerSecond;
  const windowFrames = Math.round(WINDOW_SECONDS * fps);
  const readingFrames = Math.round(READING_INTERVAL_SECONDS * fps);
  const candidates: number[] = [];
  const highest = targetBpm * (1 + COMPARE_RANGE);
  for (let bpm = targetBpm * (1 - COMPARE_RANGE); bpm <= highest; bpm += BPM_STEP) {
    candidates.push(bpm);
  }

  const attacks: number[] = [];
  let untilReading = Math.round(FIRST_READING_SECONDS * fps);

  const read = (): TempoReading => {
    const n = attacks.length;
    const mean = attacks.reduce((sum, a) => sum + a, 0) / n;
    const windowed = attacks.map(
      (a, i) => (a - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 1)) / (n + 1))),
    );
    const strengths = candidates.map((bpm) =>
      PULSES_PER_BEAT.map((p) => pulseStrength(windowed, (p * bpm) / 60 / fps)),
    );
    const scores = strengths.map((perPulse) => perPulse.reduce((sum, s) => sum + s, 0));
    const best = scores.indexOf(Math.max(...scores));
    const bpm = candidates[best]! + BPM_STEP * peakOffset(scores, best);
    const regularity = shareOfEnergy(strengths[best]!, windowed);

    const isNearTarget = Math.abs(bpm / targetBpm - 1) <= SEARCH_RANGE;
    if (!isNearTarget || regularity < NO_BEAT_REGULARITY) return { bpm: null, confidence: 0 };
    return { bpm, confidence: Math.min(1, regularity / FULL_CONFIDENCE_REGULARITY) };
  };

  return {
    push(samples) {
      let reading: TempoReading | null = null;
      onsets.push(samples, (attack) => {
        attacks.push(attack);
        if (attacks.length > windowFrames) attacks.shift();
        if (--untilReading === 0) {
          untilReading = readingFrames;
          reading = read();
        }
      });
      return reading;
    },
  };
}

/** Fourier magnitude of the attacks at one pulse rate, given in cycles per frame. */
function pulseStrength(windowed: number[], cyclesPerFrame: number): number {
  // Turning a unit vector by a fixed angle each frame avoids a sine and cosine per sample.
  const turnRe = Math.cos(2 * Math.PI * cyclesPerFrame);
  const turnIm = Math.sin(2 * Math.PI * cyclesPerFrame);
  let unitRe = 1;
  let unitIm = 0;
  let re = 0;
  let im = 0;
  for (const value of windowed) {
    re += value * unitRe;
    im += value * unitIm;
    const nextRe = unitRe * turnRe - unitIm * turnIm;
    unitIm = unitRe * turnIm + unitIm * turnRe;
    unitRe = nextRe;
  }
  return Math.hypot(re, im);
}

/** Fraction of the windowed signal's energy explained by sinusoids of these strengths. */
function shareOfEnergy(strengths: number[], windowed: number[]): number {
  const energy = windowed.reduce((sum, v) => sum + v * v, 0);
  if (energy === 0) return 0;
  // A lone sinusoid under a Hann window scores n/3 times its own energy.
  const explained = strengths.reduce((sum, s) => sum + s * s, 0);
  return explained / ((energy * windowed.length) / 3);
}

/** Sub-step position of a peak, from the parabola through it and its neighbours. */
function peakOffset(scores: number[], best: number): number {
  const left = scores[best - 1];
  const right = scores[best + 1];
  if (left === undefined || right === undefined) return 0;
  const curvature = left - 2 * scores[best]! + right;
  return curvature === 0 ? 0 : (0.5 * (left - right)) / curvature;
}
