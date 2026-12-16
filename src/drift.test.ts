import { expect, it } from "vitest";
import { drift } from "./drift";

it("says how far ahead of the target the band is", () => {
  expect(drift(122.1, 120)).toMatchObject({ amount: "+2", label: "ahead" });
});

it("says how far behind the target the band is", () => {
  expect(drift(117.2, 120)).toMatchObject({ amount: "−3", label: "behind" });
});

it.each([119, 119.6, 120, 121, 121.4])("treats %s as on a target of 120, within the tracker's error", (bpm) => {
  expect(drift(bpm, 120)).toMatchObject({ amount: "✓", label: "on target" });
});

it("has nothing to say without a beat or a target", () => {
  expect(drift(null, 120)).toBeNull();
  expect(drift(120, null)).toBeNull();
});
