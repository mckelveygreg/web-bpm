import { describe, expect, it } from "vitest";
import { READINGS_PER_SECOND } from "../src/utils/tuner";
import { createYin } from "../src/utils/yin";
import { sustainedNote } from "./support/synth";

const WINDOW = 8192;

/** Every semitone from a bass low E (41 Hz) to a fiddle B5 (988 Hz). */
const NOTES = Array.from({ length: 56 }, (_, i) => 440 * 2 ** ((i - 41) / 12));

const centsBetween = (a: number, b: number) => 1200 * Math.log2(a / b);

describe("yin", () => {
  it.each([44100, 48000])("reads every note within 2 cents at %i Hz", (sampleRate) => {
    const yin = createYin(WINDOW, sampleRate);
    for (const hz of NOTES) {
      const audio = sustainedNote({ sampleRate, seconds: WINDOW / sampleRate, hz });

      const heard = yin(audio);

      expect(heard, `${hz} Hz`).not.toBeNull();
      expect(Math.abs(centsBetween(heard!, hz)), `${hz} Hz`).toBeLessThan(2);
    }
  });

  it.each([41.2, 98, 440, 987.77])("stays within 2 cents of a held %d Hz note in a hissy room", (hz) => {
    const sampleRate = 48000;
    const yin = createYin(WINDOW, sampleRate);
    const audio = sustainedNote({ sampleRate, seconds: 3, hz, noise: 0.005, decay: 1 });

    for (let at = 0; at + WINDOW <= audio.length; at += sampleRate / READINGS_PER_SECOND) {
      const heard = yin(audio.subarray(at, at + WINDOW));

      expect(heard).not.toBeNull();
      expect(Math.abs(centsBetween(heard!, hz))).toBeLessThan(2);
    }
  });

  it("takes under 2 ms a reading", () => {
    const audio = sustainedNote({ sampleRate: 48000, seconds: WINDOW / 48000, hz: 110 });
    const yin = createYin(WINDOW, 48000);
    const times = Array.from({ length: 50 }, () => {
      const start = performance.now();
      yin(audio);
      return performance.now() - start;
    });

    expect(times.sort((a, b) => a - b)[25]).toBeLessThan(2);
  });
});
