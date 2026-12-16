// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import BpmDisplay from "./BpmDisplay";

afterEach(cleanup);

const show = (bpm: number | null) =>
  render(<BpmDisplay isActive bpm={bpm} targetBpm={120} isStable audioLevel={0} />);

it("shows the drift beside the tempo", () => {
  show(123);
  expect(screen.getByText("123.0")).toBeTruthy();
  expect(screen.getByText("+3")).toBeTruthy();
  expect(screen.getByText("ahead")).toBeTruthy();
});

it("leaves the drift blank when no beat is heard", () => {
  show(null);
  expect(screen.queryByText(/ahead|behind|on target/)).toBeNull();
});
