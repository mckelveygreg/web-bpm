import { expect, it } from "vitest";
import { driftFrom, driftInWords } from "./drift";

it("says how far ahead of the target the band is", () => {
  expect(driftFrom(122.1, 120)).toMatchObject({ amount: "+2", label: "ahead" });
});

it("says how far behind the target the band is", () => {
  expect(driftFrom(117.2, 120)).toMatchObject({ amount: "−3", label: "behind" });
});

it.each([119, 119.6, 120, 121, 121.4])("treats %s as on a target of 120, within the tracker's error", (bpm) => {
  expect(driftFrom(bpm, 120)).toMatchObject({ amount: "✓", label: "on target" });
});

it("has nothing to say without a beat or a target", () => {
  expect(driftFrom(null, 120)).toBeNull();
  expect(driftFrom(120, null)).toBeNull();
});

it("treats the same distance ahead and behind alike", () => {
  expect(driftFrom(121.5, 120)).toMatchObject({ amount: "+2", label: "ahead" });
  expect(driftFrom(118.5, 120)).toMatchObject({ amount: "−2", label: "behind" });
});

it.each([
  [123, "3 ahead"],
  [118, "2 behind"],
  [121, "On target"],
])("says a tempo of %s against a target of 120 is %s", (bpm, words) => {
  expect(driftInWords(driftFrom(bpm, 120)!)).toBe(words);
});
