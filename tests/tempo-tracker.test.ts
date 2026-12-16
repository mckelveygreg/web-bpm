import { describe, expect, it } from "vitest";
import { listen } from "./support/listen";
import { boomChuck, createNoise } from "./support/synth";

const SAMPLE_RATE = 48000;

describe("tempo tracker", () => {
  it("reads a steady tempo when the target is a few BPM off", () => {
    const audio = boomChuck({ sampleRate: SAMPLE_RATE, seconds: 20, bpmAt: () => 117 });

    const last = listen(audio, SAMPLE_RATE, 122).at(-1)!;

    expect(last.bpm).toBeGreaterThan(116.5);
    expect(last.bpm).toBeLessThan(117.5);
  });

  it.each([
    ["silence", 0],
    ["room noise", 0.003],
    ["loud noise", 0.2],
  ])("hears no tempo in %s", (_, level) => {
    const noise = createNoise();
    const audio = Float32Array.from({ length: SAMPLE_RATE * 20 }, () => noise() * level);

    const readings = listen(audio, SAMPLE_RATE, 120);

    expect(readings.length).toBeGreaterThan(0);
    expect(readings.every((r) => r.bpm === null && r.confidence < 0.5)).toBe(true);
  });

  it("is confident in a steady rhythm", () => {
    const audio = boomChuck({ sampleRate: SAMPLE_RATE, seconds: 20, bpmAt: () => 117 });

    expect(listen(audio, SAMPLE_RATE, 117).at(-1)!.confidence).toBeGreaterThan(0.9);
  });

  it("shows a 3 BPM speed-up, half of it within 5 seconds", () => {
    const changeAt = 20;
    const audio = boomChuck({
      sampleRate: SAMPLE_RATE,
      seconds: 35,
      bpmAt: (t) => (t < changeAt ? 117 : 120),
    });

    const readings = listen(audio, SAMPLE_RATE, 117);
    const bpmAfter = (delay: number) => readings.find((r) => r.seconds >= changeAt + delay)!.bpm!;

    expect(Math.abs(bpmAfter(0) - 117)).toBeLessThan(0.5);
    expect(bpmAfter(5)).toBeGreaterThan(118.5);
    expect(Math.abs(bpmAfter(9) - 120)).toBeLessThan(0.5);
  });

  it("gives a first tempo within 5 seconds", () => {
    const audio = boomChuck({ sampleRate: SAMPLE_RATE, seconds: 10, bpmAt: () => 117 });

    const first = listen(audio, SAMPLE_RATE, 120).find((r) => r.bpm !== null)!;

    expect(first.seconds).toBeLessThan(5);
    expect(Math.abs(first.bpm! - 117)).toBeLessThan(2);
  });

  it("works with a quiet 44.1 kHz microphone", () => {
    const audio = boomChuck({ sampleRate: 44100, seconds: 15, bpmAt: () => 92, gain: 0.02 });

    const last = listen(audio, 44100, 95).at(-1)!;

    expect(Math.abs(last.bpm! - 92)).toBeLessThan(0.5);
  });

  it.each([
    [100, 120],
    [90, 120],
    [145, 120],
    [117, 100],
  ])("reports no tempo when playing at %i with the target at %i", (actual, targetBpm) => {
    const audio = boomChuck({ sampleRate: SAMPLE_RATE, seconds: 20, bpmAt: () => actual });

    expect(listen(audio, SAMPLE_RATE, targetBpm).at(-1)!.bpm).toBeNull();
  });

  it.each([
    ["without a target", null],
    ["with a target", 120],
  ])("is settling until it has heard a full 8 seconds, %s", (_, targetBpm) => {
    const audio = boomChuck({ sampleRate: SAMPLE_RATE, seconds: 15, bpmAt: () => 117 });

    const tempos = listen(audio, SAMPLE_RATE, targetBpm).filter((r) => r.bpm !== null);
    const early = tempos.filter((r) => r.seconds < 8);
    const late = tempos.filter((r) => r.seconds > 8.5);

    expect(early.length).toBeGreaterThan(10);
    expect(early.every((r) => !r.isSteady)).toBe(true);
    expect(late.length).toBeGreaterThan(10);
    expect(late.every((r) => r.isSteady)).toBe(true);
  });

  it("settles again when the band changes tempo, and when it stops", () => {
    const band = boomChuck({
      sampleRate: SAMPLE_RATE,
      seconds: 35,
      bpmAt: (t) => (t < 15 ? 117 : 130),
    });
    const audio = new Float32Array(SAMPLE_RATE * 45);
    audio.set(band);

    const readings = listen(audio, SAMPLE_RATE);
    const between = (from: number, to: number) =>
      readings.filter((r) => r.seconds > from && r.seconds < to);

    expect(between(10, 15).every((r) => r.isSteady)).toBe(true);
    expect(between(15, 25).some((r) => r.bpm !== null && !r.isSteady)).toBe(true);
    expect(between(26, 35).every((r) => r.isSteady)).toBe(true);
    expect(between(44, 45).some((r) => r.isSteady)).toBe(false);
  });

  describe("when the target changes partway", () => {
    const changeAt = 12;
    const band = boomChuck({ sampleRate: SAMPLE_RATE, seconds: 16, bpmAt: () => 117 });
    /** Leaves out a reading from the piece of audio the change arrives in. */
    const readingsAfter = (from: number | null, to: number | null) =>
      listen(band, SAMPLE_RATE, (t) => (t < changeAt ? from : to)).filter(
        (r) => r.seconds > changeAt + 0.05,
      );

    // The band didn't change, and the sound heard so far is a full window.
    it.each([
      ["set", null, 120],
      ["moved", 120, 110],
      ["cleared", 120, null],
    ])("stays steady when the target is %s", (_, from, to) => {
      const readings = readingsAfter(from, to);

      expect(readings.length).toBeGreaterThan(15);
      expect(readings.every((r) => r.isSteady && Math.abs(r.bpm! - 117) < 0.5)).toBe(true);
    });

    it("finds the tempo at once when the new target takes it in", () => {
      const readings = readingsAfter(100, 120);

      expect(readings[0]!.seconds).toBeLessThan(changeAt + 0.3);
      expect(readings.every((r) => r.isSteady && Math.abs(r.bpm! - 117) < 0.5)).toBe(true);
    });

    it("reports no tempo once the new target leaves it out", () => {
      const readings = readingsAfter(120, 100);

      expect(readings.length).toBeGreaterThan(15);
      expect(readings.every((r) => r.bpm === null && !r.isSteady)).toBe(true);
    });

    it("is still settling when the target changes before a full 8 seconds", () => {
      const readings = listen(band, SAMPLE_RATE, (t) => (t < 5 ? null : 120));
      const early = readings.filter((r) => r.seconds > 5 && r.seconds < 8);

      expect(early.length).toBeGreaterThan(10);
      expect(early.every((r) => !r.isSteady)).toBe(true);
    });
  });

  describe("without a target", () => {
    const tempos = Array.from({ length: 25 }, (_, i) => 60 + 5 * i);

    it.each(tempos)("reads a steady %i BPM, never at half or double speed", (actual) => {
      const audio = boomChuck({ sampleRate: SAMPLE_RATE, seconds: 15, bpmAt: () => actual });

      const readings = listen(audio, SAMPLE_RATE).filter((r) => r.seconds > 8);

      expect(readings.length).toBeGreaterThan(30);
      for (const { bpm } of readings) expect(Math.abs(bpm! - actual)).toBeLessThan(1);
    });

    it.each([
      ["silence", 0],
      ["room noise", 0.003],
      ["loud noise", 0.2],
    ])("is never steady in %s", (_, level) => {
      const noise = createNoise();
      const audio = Float32Array.from({ length: SAMPLE_RATE * 20 }, () => noise() * level);

      const readings = listen(audio, SAMPLE_RATE);

      expect(readings.length).toBeGreaterThan(0);
      expect(readings.every((r) => r.bpm === null && !r.isSteady)).toBe(true);
    });
  });
});
