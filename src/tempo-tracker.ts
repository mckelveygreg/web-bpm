import { createOnsetEnvelope, type Attack } from "./onset-envelope";

/** Longer is steadier, shorter reacts faster: 8 s shows half of a tempo change in about 4 s. */
const WINDOW_SECONDS = 8;
/** Enough for a rough first tempo; the window then grows to full length. */
const FIRST_READING_SECONDS = 4;
/** With a target, tempos this far either side of it are reported. */
const SEARCH_RANGE = 0.15;
/**
 * Tempos this far out are compared too. A tempo outside the range also fits a
 * false one inside it (90 looks a bit like 135), but fits its true value better.
 */
const COMPARE_RANGE = 0.4;
/** Without a target, tempos from here to here are reported. */
const OPEN_LOWEST = 60;
const OPEN_HIGHEST = 180;
const BPM_STEP = 0.5;
const READING_INTERVAL_SECONDS = 0.2;
/** The beat, the boom-chuck halves and the sixteenth notes all pulse at multiples of the tempo. */
const PULSES_PER_BEAT = [1, 2, 4];
/**
 * Twice a slow tempo is still within a search without a target, and only its
 * sixteenth notes tell the two apart. Sharp attacks look a little like
 * sixteenths, so there they count for less.
 */
const OPEN_PULSE_WEIGHTS = [1, 1, 0.6];
const TARGET_PULSE_WEIGHTS = [1, 1, 1];
/**
 * Regularity is the share of attack energy that falls on the pulse. On real
 * recordings music sits around 0.4 and noise stays under 0.1.
 */
const NO_BEAT_REGULARITY = 0.1;
/**
 * Without a target, noise has more tempos to match by chance: up to 0.09 in a
 * full window, and more in a shorter one, in proportion.
 */
const OPEN_NO_BEAT_REGULARITY = 0.12;
const FULL_CONFIDENCE_REGULARITY = 0.4;
const STEADY_CONFIDENCE = 0.5;
/**
 * Beats have a chuck between them, so the pulse at twice the tempo is stronger
 * by at least this ratio. On real recordings it nearly always is, by 1.5 or more.
 */
const SUBDIVIDED_RATIO = 1.2;
/**
 * When the pulse at half the tempo is at least this strong in the bass, next to
 * the pulse at the tempo, the bass is playing only every other one.
 */
const ALTERNATING_BASS_RATIO = 0.2;

export interface TempoReading {
  /** Null when no regular beat can be heard. */
  bpm: number | null;
  /** 0 to 1: how regular the beat is. */
  confidence: number;
  /** False while settling: the tempo may still be far off. Never true without a tempo. */
  isSteady: boolean;
}

export const NO_READING: TempoReading = { bpm: null, confidence: 0, isSteady: false };

export interface TempoTracker {
  /** Feed mono audio of any length; returns a reading about five times a second. */
  push: (samples: Float32Array) => TempoReading | null;
  /**
   * Changes what the next reading searches, keeping the sound heard so far. A
   * tempo the new search still finds stays steady, because being steady is
   * about how much has been heard and how regular it is, not about the target.
   */
  setTarget: (targetBpm: number | null) => void;
}

interface TempoTrackerOptions {
  sampleRate: number;
  /** The tempo being aimed for, if there is one; the search covers 15% either side. */
  targetBpm: number | null;
}

interface Search {
  /** Every tempo compared, `BPM_STEP` apart. */
  candidates: number[];
  /** Tempos outside these are compared but not reported. */
  lowest: number;
  highest: number;
  /** How much each of `PULSES_PER_BEAT` counts. */
  pulseWeights: number[];
  /** The regularity below which there is no beat, after hearing this share of a full window. */
  noBeatBelow: (windowShare: number) => number;
}

function searchFor(targetBpm: number | null): Search {
  if (targetBpm === null) {
    // Reaching just past each end lets a tempo at the end be a peak.
    const lowest = OPEN_LOWEST - BPM_STEP;
    const highest = OPEN_HIGHEST + BPM_STEP;
    return {
      candidates: tempos(lowest - BPM_STEP, highest + BPM_STEP),
      lowest,
      highest,
      pulseWeights: OPEN_PULSE_WEIGHTS,
      noBeatBelow: (windowShare) => OPEN_NO_BEAT_REGULARITY / windowShare,
    };
  }
  return {
    candidates: tempos(targetBpm * (1 - COMPARE_RANGE), targetBpm * (1 + COMPARE_RANGE)),
    lowest: targetBpm * (1 - SEARCH_RANGE),
    highest: targetBpm * (1 + SEARCH_RANGE),
    pulseWeights: TARGET_PULSE_WEIGHTS,
    noBeatBelow: () => NO_BEAT_REGULARITY,
  };
}

function tempos(from: number, to: number): number[] {
  const list: number[] = [];
  for (let bpm = from; bpm <= to; bpm += BPM_STEP) list.push(bpm);
  return list;
}

export function createTempoTracker({ sampleRate, targetBpm }: TempoTrackerOptions): TempoTracker {
  const onsets = createOnsetEnvelope(sampleRate);
  const fps = onsets.framesPerSecond;
  const windowFrames = Math.round(WINDOW_SECONDS * fps);
  const readingFrames = Math.round(READING_INTERVAL_SECONDS * fps);
  // Only reading uses the search, so it can change without losing the attacks heard so far.
  let search = searchFor(targetBpm);

  const attacks: Attack[] = [];
  let untilReading = Math.round(FIRST_READING_SECONDS * fps);

  /** Whether the pulses at this tempo are really a slower tune's booms and chucks. */
  const isDoubleSpeed = (bpm: number): boolean => {
    const strengthIn = (part: keyof Attack, tempo: number) =>
      pulseStrength(hannWindowed(attacks.map((attack) => attack[part])), tempo / 60 / fps);
    return (
      strengthIn("all", 2 * bpm) < SUBDIVIDED_RATIO * strengthIn("all", bpm) &&
      strengthIn("bass", bpm / 2) > ALTERNATING_BASS_RATIO * strengthIn("bass", bpm)
    );
  };

  const read = (): TempoReading => {
    const { candidates, lowest, highest, pulseWeights, noBeatBelow } = search;
    const windowed = hannWindowed(attacks.map((attack) => attack.all));
    const strengths = candidates.map((bpm) =>
      PULSES_PER_BEAT.map((p) => pulseStrength(windowed, (p * bpm) / 60 / fps)),
    );
    const scores = strengths.map((perPulse) => perPulse.reduce((sum, s, i) => sum + s * pulseWeights[i]!, 0));
    const best = scores.indexOf(Math.max(...scores));
    const peak = candidates[best]! + BPM_STEP * peakOffset(scores, best);
    const bpm = peak / 2 >= lowest && isDoubleSpeed(peak) ? peak / 2 : peak;
    const regularity = shareOfEnergy(strengths[best]!, windowed);

    const isInRange = bpm >= lowest && bpm <= highest;
    const windowShare = attacks.length / windowFrames;
    if (!isInRange || regularity < noBeatBelow(windowShare)) return NO_READING;
    const confidence = Math.min(1, regularity / FULL_CONFIDENCE_REGULARITY);
    return { bpm, confidence, isSteady: windowShare === 1 && confidence > STEADY_CONFIDENCE };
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
    setTarget(targetBpm) {
      search = searchFor(targetBpm);
    },
  };
}

/** Centred on zero and faded in and out, so each tempo is one clean peak. */
function hannWindowed(values: number[]): number[] {
  const n = values.length;
  const mean = values.reduce((sum, v) => sum + v, 0) / n;
  return values.map(
    (v, i) => (v - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 1)) / (n + 1))),
  );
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
