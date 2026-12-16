import { expect, it } from "vitest";
import { driftInWords } from "./drift";

it.each([
  [123, "3 ahead"],
  [122.1, "2 ahead"],
  [118, "2 behind"],
  [117.2, "3 behind"],
])("says a tempo of %s against a target of 120 is %s", (bpm, words) => {
  expect(driftInWords(bpm, 120)).toBe(words);
});

it.each([119, 119.6, 120, 121, 121.4])("treats %s as on a target of 120, within the tracker's error", (bpm) => {
  expect(driftInWords(bpm, 120)).toBe("On target");
});

it("has nothing to say without a beat or a target", () => {
  expect(driftInWords(null, 120)).toBeNull();
  expect(driftInWords(120, null)).toBeNull();
});

it("treats the same distance ahead and behind alike", () => {
  expect(driftInWords(121.5, 120)).toBe("2 ahead");
  expect(driftInWords(118.5, 120)).toBe("2 behind");
});
