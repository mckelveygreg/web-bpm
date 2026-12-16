// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FakeAudioContext } from "../test/fake-audio-context";
import TunerPage from "./TunerPage";

beforeEach(() => {
  vi.useFakeTimers();
  FakeAudioContext.instances = [];
  vi.stubGlobal("AudioContext", FakeAudioContext);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("leaving the page fades the reference tone out before closing its audio", () => {
  const { unmount } = render(<TunerPage />);
  fireEvent.click(screen.getByRole("button", { name: "A" }));
  vi.advanceTimersByTime(1000);
  const [ctx] = FakeAudioContext.instances;
  const playing = ctx!.level;
  expect(playing).toBeGreaterThan(0);

  unmount();
  vi.advanceTimersByTime(10);
  expect(ctx!.level).toBeGreaterThan(0);
  expect(ctx!.level).toBeLessThan(playing);
  vi.advanceTimersByTime(1000);

  expect(ctx!.closed).toBe(true);
  expect(ctx!.levelAtClose).toBe(0);
});

test("coming back shows no tone playing, and tones still work", () => {
  const first = render(<TunerPage />);
  fireEvent.click(screen.getByRole("button", { name: "A" }));
  first.unmount();

  render(<TunerPage />);
  expect(screen.getByText("Reference tones")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "A" }));
  vi.advanceTimersByTime(1000);

  expect(screen.getByText("Playing A")).toBeTruthy();
  expect(FakeAudioContext.instances.map((ctx) => ctx.level > 0)).toEqual([false, true]);
});
