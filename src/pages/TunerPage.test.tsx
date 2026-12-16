// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FakeAudioContext } from "../test/fake-audio-context";
import { installFakeMicrophone } from "../test/fake-microphone";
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

describe("with a microphone", () => {
  let mic: ReturnType<typeof installFakeMicrophone>;
  const cents = (hz: number, by: number) => hz * 2 ** (by / 1200);
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const spokenState = () => screen.getByRole("status").textContent;

  beforeEach(async () => {
    mic = installFakeMicrophone(48000);
    render(<TunerPage />);
    await wait(0);
  });

  test("says which way and how far out a note is, and when it is in tune", async () => {
    expect(screen.getByText("Listening")).toBeTruthy();

    mic.holdNote(cents(440, -20));
    await wait(1000);
    expect(screen.getByText("20 cents flat")).toBeTruthy();
    expect(spokenState()).toBe("A, too low");

    mic.holdNote(cents(440, 12));
    await wait(1000);
    expect(screen.getByText("12 cents sharp")).toBeTruthy();

    mic.holdNote(440);
    await wait(1000);
    expect(screen.getByText("In tune")).toBeTruthy();

    mic.holdNote(0);
    await wait(1000);
    expect(screen.getByText("Listening")).toBeTruthy();
  });

  test("names a sharp note", async () => {
    mic.holdNote(92.5);
    await wait(1000);

    expect(spokenState()).toBe("F sharp, in tune");
    expect(screen.getByText("F#2 · 92.5 Hz")).toBeTruthy();
  });

  test("reference tones cover naturals, sharps and flats", async () => {
    const speaker = () => FakeAudioContext.instances.flatMap((ctx) => ctx.oscillators).at(-1)!;

    press("B");
    expect(screen.getByText("Playing B")).toBeTruthy();
    expect(speaker().frequency.value).toBeCloseTo(493.88, 1);
    press("Flat");
    expect(screen.getByText("Playing B flat")).toBeTruthy();
    expect(speaker().frequency.value).toBeCloseTo(466.16, 1);

    press("F");
    press("Sharp");
    expect(screen.getByText("Playing F sharp")).toBeTruthy();
    expect(speaker().frequency.value).toBeCloseTo(369.99, 1);
  });

  test("does not tune to its own reference tone, during it or just after", async () => {
    mic.holdNote(cents(220, -20));
    await wait(1000);
    press("C");
    await wait(0);
    expect(screen.getByText("Not listening")).toBeTruthy();
    for (let i = 0; i < 20; i++) {
      await wait(50);
      expect(screen.queryByText(/^In tune$|cents/)).toBeNull();
    }

    mic.holdNote(0);
    press("C");
    for (let i = 0; i < 20; i++) {
      await wait(50);
      expect(screen.getByText("Listening")).toBeTruthy();
    }

    mic.holdNote(cents(220, -20));
    await wait(1000);
    expect(screen.getByText("20 cents flat")).toBeTruthy();
  });
});
