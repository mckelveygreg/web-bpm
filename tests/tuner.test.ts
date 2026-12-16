import { describe, expect, it } from "vitest";
import { createTuner, READINGS_PER_SECOND } from "../src/utils/tuner";
import { createNoise, sustainedNote } from "./support/synth";

const SAMPLE_RATE = 48000;
const WINDOW = 8192;

/** Plays audio to a tuner at the rate the app takes readings. */
function hear(audio: Float32Array) {
  const tuner = createTuner(WINDOW, SAMPLE_RATE);
  const readings = [];
  for (let at = 0; at + WINDOW <= audio.length; at += SAMPLE_RATE / READINGS_PER_SECOND) {
    readings.push(tuner.read(audio.subarray(at, at + WINDOW)));
  }
  return readings;
}

const play = (hz: number, seconds = 1, noise = 0) =>
  sustainedNote({ sampleRate: SAMPLE_RATE, seconds, hz, noise });

const join = (...parts: Float32Array[]) => Float32Array.from(parts.flatMap((p) => [...p]));

describe("tuner", () => {
  it("reads at least 10 times a second", () => {
    expect(READINGS_PER_SECOND).toBeGreaterThanOrEqual(10);
  });

  it.each([
    [41.2, "E", 1, 0],
    [196, "G", 3, 0],
    [440, "A", 4, 0],
    [445, "A", 4, 20],
    [987.77, "B", 5, 0],
  ])("names %d Hz", (hz, note, octave, cents) => {
    const last = hear(play(hz)).at(-1)!;

    expect(last).toMatchObject({ note, octave });
    expect(Math.abs(last.cents - cents)).toBeLessThanOrEqual(1);
    expect(Math.abs(last.frequency - hz)).toBeLessThanOrEqual(0.5);
  });

  it.each([
    [0, true],
    [4, true],
    [-4, true],
    [10, false],
    [-10, false],
  ])("calls a note %d cents out in tune: %s", (cents, isInTune) => {
    expect(hear(play(440 * 2 ** (cents / 1200))).at(-1)).toMatchObject({ isInTune });
  });

  it("does not flicker for a note held at the edge of in tune", () => {
    // Wavers between 4 and 7 cents sharp, once a second.
    let phase = 0;
    const audio = Float32Array.from({ length: SAMPLE_RATE * 5 }, (_, i) => {
      const cents = 5.5 + 1.5 * Math.sin((2 * Math.PI * i) / SAMPLE_RATE);
      phase += (2 * Math.PI * 440 * 2 ** (cents / 1200)) / SAMPLE_RATE;
      return 0.3 * Math.sin(phase);
    });

    const states = hear(audio)
      .filter((r) => r !== null)
      .map((r) => r.isInTune);

    expect(states.filter((state, i) => i > 0 && state !== states[i - 1]).length).toBeLessThanOrEqual(1);
  });

  it("keeps one name for a held note halfway between two", () => {
    const readings = hear(play(440 * 2 ** (0.5 / 12), 3, 0.02)).filter((r) => r !== null);

    expect(readings.length).toBeGreaterThan(40);
    expect(new Set(readings.map((r) => r.note)).size).toBe(1);
  });

  it.each([
    [41.2, 1, 0.3],
    [82.4, 2, 0.6],
  ])("keeps the octave of a fading %d Hz string with a weak fundamental", (hz, octave, decay) => {
    const harmonics = [0.1, 1, 0.35, 0.4, 0.1, 0.2];
    const hiss = createNoise();
    // Higher harmonics die away faster, as on a plucked string.
    const audio = Float32Array.from({ length: SAMPLE_RATE * 4 }, (_, i) => {
      const t = i / SAMPLE_RATE;
      return harmonics.reduce(
        (sum, level, h) =>
          sum +
          0.2 * level * Math.exp(-decay * (h + 1) * t) * Math.sin(2 * Math.PI * hz * (h + 1) * t + h),
        0.0005 * hiss(),
      );
    });

    const readings = hear(audio).slice(1);

    expect(readings.every((r) => r?.note === "E" && r.octave === octave)).toBe(true);
  });

  it("holds the note through a moment it cannot read", () => {
    const noise = createNoise();
    const scrape = Float32Array.from({ length: SAMPLE_RATE * 0.03 }, () => noise());
    const audio = join(play(220), scrape, play(220));

    const readings = hear(audio).slice(5);

    expect(readings.every((r) => r?.note === "A" && r.octave === 3)).toBe(true);
  });

  it("follows a change of note within half a second", () => {
    const readings = hear(join(play(293.66), play(440)));
    const changed = Math.ceil((1.5 - WINDOW / SAMPLE_RATE) * READINGS_PER_SECOND);

    expect(readings.slice(changed).every((r) => r?.note === "A")).toBe(true);
  });

  it("goes blank within half a second of silence", () => {
    const readings = hear(join(play(220), new Float32Array(SAMPLE_RATE)));
    const ended = Math.ceil((1.5 - WINDOW / SAMPLE_RATE) * READINGS_PER_SECOND);

    expect(readings[10]?.note).toBe("A");
    expect(readings.slice(ended).every((r) => r === null)).toBe(true);
  });

  it.each([0, 0.003, 0.2])("shows no note for room noise at level %d", (level) => {
    const noise = createNoise();
    const audio = Float32Array.from({ length: SAMPLE_RATE * 5 }, () => noise() * level);

    expect(hear(audio).every((r) => r === null)).toBe(true);
  });
});
