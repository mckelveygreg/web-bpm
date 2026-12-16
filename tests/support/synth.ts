/** Deterministic pseudo-random numbers in [-1, 1], so every run hears the same audio. */
export function createNoise(seed = 1): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state / 0xffffffff) * 2 - 1;
  };
}

interface BoomChuckOptions {
  sampleRate: number;
  seconds: number;
  /** Tempo at a given time; boom on the beat, chuck halfway between. */
  bpmAt: (seconds: number) => number;
  gain?: number;
}

/** A drumless old-time rhythm section: bass note on the beat, strummed chord off it. */
export function boomChuck({ sampleRate, seconds, bpmAt, gain = 1 }: BoomChuckOptions) {
  const audio = new Float32Array(Math.round(sampleRate * seconds));
  const noise = createNoise(7);
  const pluck = (at: number, freqs: number[], level: number, decay: number) => {
    const start = Math.round(at * sampleRate);
    const length = Math.min(audio.length - start, Math.round(sampleRate * 0.4));
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      let value = noise() * 0.3 * Math.exp(-t * 80);
      for (const f of freqs) value += Math.sin(2 * Math.PI * f * t) / freqs.length;
      audio[start + i]! += value * level * gain * Math.exp(-t * decay);
    }
  };
  let boom = true;
  for (let t = 0; t < seconds; t += 30 / bpmAt(t)) {
    if (boom) pluck(t, [98, 196], 0.4, 6);
    else pluck(t, [294, 392, 494, 587], 0.25, 12);
    boom = !boom;
  }
  return audio;
}

interface SustainedNoteOptions {
  sampleRate: number;
  seconds: number;
  hz: number;
  /** Level of each harmonic, starting with the fundamental. */
  harmonics?: number[];
  /** Room noise level. */
  noise?: number;
  /** How fast the note dies away; 0 for a bowed note. */
  decay?: number;
}

/** One held note, like an open string. */
export function sustainedNote({
  sampleRate,
  seconds,
  hz,
  harmonics = [1, 0.6, 0.4, 0.3, 0.2],
  noise = 0,
  decay = 0,
}: SustainedNoteOptions) {
  const hiss = createNoise(3);
  return Float32Array.from({ length: Math.round(sampleRate * seconds) }, (_, i) => {
    const t = i / sampleRate;
    let value = 0;
    harmonics.forEach((level, h) => {
      value += level * Math.sin(2 * Math.PI * hz * (h + 1) * t + h);
    });
    return 0.2 * value * Math.exp(-t * decay) + noise * hiss();
  });
}
