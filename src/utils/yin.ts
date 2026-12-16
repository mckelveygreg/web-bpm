import FFT from "fft.js";

const YIN_THRESHOLD = 0.15;
/** How far each side of a dip to fit, as a share of the period. */
const DIP_REACH = 1 / 32;

/**
 * Step 5: how far the bottom of the dip around `lowest` lies from it, in
 * fractions of a sample. The dip is fitted with a parabola by least squares
 * over a width that grows with the period: low notes have wide, flat dips whose
 * lowest sample is decided by noise.
 */
function dipOffset(diff: Float64Array, lowest: number): number {
  const reach = Math.min(
    Math.max(1, Math.round(lowest * DIP_REACH)),
    diff.length - 1 - lowest,
  );
  if (reach < 1) return 0;

  let sumX2 = 0;
  let sumX4 = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumX2Y = 0;
  for (let x = -reach; x <= reach; x++) {
    const y = diff[lowest + x]!;
    sumX2 += x ** 2;
    sumX4 += x ** 4;
    sumY += y;
    sumXY += x * y;
    sumX2Y += x ** 2 * y;
  }
  const count = 2 * reach + 1;
  const slope = sumXY / sumX2;
  const curve = (count * sumX2Y - sumX2 * sumY) / (count * sumX4 - sumX2 ** 2);
  const offset = -slope / (2 * curve);
  return curve > 0 && Math.abs(offset) <= reach ? offset : 0;
}

/**
 * Builds a YIN pitch detector for buffers of `bufferSize` samples (a power of two).
 * It returns the fundamental frequency in Hz, or null if no pitch is found.
 */
export function createYin(
  bufferSize: number,
  sampleRate: number,
): (buffer: Float32Array) => number | null {
  const halfLen = bufferSize / 2;
  const fft = new FFT(bufferSize);
  const firstHalf = new Float32Array(bufferSize);
  const firstSpectrum = fft.createComplexArray();
  const spectrum = fft.createComplexArray();
  const correlation = fft.createComplexArray();
  const diff = new Float64Array(halfLen);
  const cmndf = new Float64Array(halfLen);

  /**
   * Step 2: how much the first half differs from itself `tau` samples later.
   * Expanding the square leaves two energies and a correlation, which the FFT
   * gives for every `tau` at once. No lag reaches past the buffer, so the
   * circular correlation never wraps.
   */
  const updateDifference = (buffer: Float32Array) => {
    firstHalf.set(buffer.subarray(0, halfLen));
    fft.realTransform(firstSpectrum, firstHalf);
    fft.realTransform(spectrum, buffer);
    for (let k = 0; k <= bufferSize; k += 2) {
      const aRe = firstSpectrum[k]!;
      const aIm = firstSpectrum[k + 1]!;
      const bRe = spectrum[k]!;
      const bIm = spectrum[k + 1]!;
      spectrum[k] = aRe * bRe + aIm * bIm;
      spectrum[k + 1] = aRe * bIm - aIm * bRe;
    }
    fft.completeSpectrum(spectrum);
    fft.inverseTransform(correlation, spectrum);

    let energy = 0;
    for (let i = 0; i < halfLen; i++) energy += buffer[i]! ** 2;
    let laggedEnergy = energy;
    for (let tau = 0; tau < halfLen; tau++) {
      diff[tau] = Math.max(0, energy + laggedEnergy - 2 * correlation[2 * tau]!);
      laggedEnergy += buffer[tau + halfLen]! ** 2 - buffer[tau]! ** 2;
    }
  };

  return (buffer) => {
    updateDifference(buffer);

    // Step 3: Cumulative mean normalized difference
    cmndf[0] = 1;
    let runningSum = 0;
    for (let tau = 1; tau < halfLen; tau++) {
      runningSum += diff[tau]!;
      cmndf[tau] = (diff[tau]! * tau) / runningSum;
    }

    // Step 4: Absolute threshold — lowest point of the first dip below threshold
    let tau = 2;
    while (tau < halfLen && !(cmndf[tau]! < YIN_THRESHOLD)) tau++;
    if (tau === halfLen) return null;
    let lowest = tau;
    for (; tau < halfLen && cmndf[tau]! < YIN_THRESHOLD; tau++) {
      if (cmndf[tau]! < cmndf[lowest]!) lowest = tau;
    }

    return sampleRate / (lowest + dipOffset(diff, lowest));
  };
}
