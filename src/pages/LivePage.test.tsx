// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import App from "../App";
import { FakeAudioContext } from "../test/fake-audio-context";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("AudioContext", FakeAudioContext);
  localStorage.setItem("targetBpm", "120");
  render(<App />);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});

const target = () => screen.getByLabelText<HTMLInputElement>("Target BPM");
const type = (value: string) => fireEvent.change(target(), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

test("leaving the target field puts back the last tempo that works", () => {
  type("90");
  type("9");
  expect(target().value).toBe("9");

  fireEvent.blur(target());
  expect(target().value).toBe("90");
  expect(localStorage.getItem("targetBpm")).toBe("90");
});

test("clearing the target field leaves no target", () => {
  type("");
  fireEvent.blur(target());

  expect(target().value).toBe("");
  expect(localStorage.getItem("targetBpm")).toBeNull();
});

test("tapping along fills in the target, even over a half-typed one", () => {
  type("9");
  press("Tap Tempo");
  wait(600);
  press("Tap Tempo");

  expect(target().value).toBe("100");
});

test("the light flashes on every metronome beat, including the first after a restart", () => {
  const light = () => getComputedStyle(screen.getByTestId("metronome-light")).backgroundColor;
  const dark = light();

  press("Metronome");
  expect(light()).not.toBe(dark);
  wait(200);
  expect(light()).toBe(dark);
  wait(250); // the second beat, at 120 BPM
  expect(light()).not.toBe(dark);

  press("Stop Metronome");
  wait(200);
  expect(light()).toBe(dark);

  press("Metronome");
  expect(light()).not.toBe(dark);
  wait(200);
  press("Stop Metronome");
  wait(200);
  press("Metronome");
  expect(light()).not.toBe(dark);
});

test("the light flashes when the metronome restarts straight after its first beat", () => {
  const light = () => getComputedStyle(screen.getByTestId("metronome-light")).backgroundColor;
  const dark = light();
  press("Metronome");
  wait(200);

  press("Stop Metronome");
  press("Metronome");

  expect(light()).not.toBe(dark);
});
