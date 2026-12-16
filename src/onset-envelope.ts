import FFT from "fft.js";

const FRAMES_PER_SECOND = 50;
const MIN_WINDOW_SECONDS = 0.04;
const BANDS_PER_OCTAVE = 12;
const LOWEST_BAND_HZ = 40;
const HIGHEST_BAND_HZ = 10000;
/** Below this it is mostly the bass, which plays the boom and not the chuck. */
const BASS_HZ = 200;

export interface Attack {
  /** How strongly notes are being attacked, over the whole range. */
  all: number;
  /** The part of it in the bass. */
  bass: number;
}

export interface OnsetEnvelope {
  /** Exact frame rate, after rounding the hop to whole samples. */
  framesPerSecond: number;
  /** Feed audio of any length; calls back once per completed frame. */
  push: (samples: Float32Array, onFrame: (attack: Attack) => void) => void;
}

/** Bin ranges for log-spaced bands, skipping bands narrower than one FFT bin. */
function bandEdges(sampleRate: number, fftSize: number): number[] {
  const top = Math.min(HIGHEST_BAND_HZ, sampleRate / 2);
  const edges: number[] = [];
  for (let hz = LOWEST_BAND_HZ; hz <= top; hz *= 2 ** (1 / BANDS_PER_OCTAVE)) {
    const bin = Math.round((hz * fftSize) / sampleRate);
    if (bin > (edges.at(-1) ?? 0)) edges.push(bin);
  }
  return edges;
}

/** How strongly notes are being attacked over time: the summed rise in log energy per band. */
export function createOnsetEnvelope(sampleRate: number): OnsetEnvelope {
  const hop = Math.round(sampleRate / FRAMES_PER_SECOND);
  const fftSize = 2 ** Math.ceil(Math.log2(sampleRate * MIN_WINDOW_SECONDS));
  const fft = new FFT(fftSize);
  const spectrum = fft.createComplexArray();
  const frame = new Float32Array(fftSize);
  const window = Float32Array.from(
    { length: fftSize },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / fftSize),
  );
  const edges = bandEdges(sampleRate, fftSize);
  const bassBins = (BASS_HZ * fftSize) / sampleRate;

  const ring = new Float32Array(fftSize);
  let writePos = 0;
  let untilFrame = fftSize;
  let previous: Float32Array | null = null;

  const nextAttack = (): Attack => {
    for (let i = 0; i < fftSize; i++) {
      frame[i] = ring[(writePos + i) % fftSize]! * window[i]!;
    }
    fft.realTransform(spectrum, frame);

    const bands = new Float32Array(edges.length - 1);
    const attack = { all: 0, bass: 0 };
    for (let b = 0; b < bands.length; b++) {
      const from = edges[b]!;
      const to = edges[b + 1]!;
      let sum = 0;
      for (let k = from; k < to; k++) {
        sum += Math.hypot(spectrum[2 * k]!, spectrum[2 * k + 1]!);
      }
      bands[b] = Math.log10(1 + sum / (to - from));
      if (!previous) continue;
      const rise = Math.max(0, bands[b]! - previous[b]!);
      attack.all += rise;
      if (from < bassBins) attack.bass += rise;
    }
    previous = bands;
    return attack;
  };

  return {
    framesPerSecond: sampleRate / hop,
    push(samples, onFrame) {
      for (const sample of samples) {
        ring[writePos] = sample;
        writePos = (writePos + 1) % fftSize;
        if (--untilFrame === 0) {
          untilFrame = hop;
          onFrame(nextAttack());
        }
      }
    },
  };
}
