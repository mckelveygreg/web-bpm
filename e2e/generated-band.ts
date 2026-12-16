/// <reference lib="dom" />
import type { Page } from "@playwright/test";

declare global {
  interface Window {
    openedMicrophones: MediaStreamTrack[];
    playback?: { audio: HTMLMediaElement; ear: AnalyserNode };
  }
}

/** Swaps the microphone for a steady generated beat, and keeps every track it hands out. */
export async function playBand(page: Page, bpm: number) {
  await page.addInitScript((bpm) => {
    window.openedMicrophones = [];
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const beat = ctx.createBuffer(1, Math.round((ctx.sampleRate * 60) / bpm), ctx.sampleRate);
      const samples = beat.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        const seconds = i / ctx.sampleRate;
        samples[i] = 0.8 * Math.sin(2 * Math.PI * 220 * seconds) * Math.exp(-seconds * 30);
      }
      const band = ctx.createBufferSource();
      band.buffer = beat;
      band.loop = true;
      const microphone = ctx.createMediaStreamDestination();
      band.connect(microphone);
      band.start();
      window.openedMicrophones.push(...microphone.stream.getTracks());
      return microphone.stream;
    };
  }, bpm);
}

/** Swaps the microphone for one held note, and keeps every track it hands out. */
export async function holdNote(page: Page, hz: number) {
  await page.addInitScript((hz) => {
    window.openedMicrophones = [];
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const note = ctx.createOscillator();
      note.frequency.value = hz;
      const microphone = ctx.createMediaStreamDestination();
      note.connect(microphone);
      note.start();
      window.openedMicrophones.push(...microphone.stream.getTracks());
      return microphone.stream;
    };
  }, hz);
}

export function microphoneStates(page: Page): Promise<MediaStreamTrackState[]> {
  return page.evaluate(() => window.openedMicrophones.map((track) => track.readyState));
}

const RISING_FROM_HZ = 300;
const RISING_HZ_PER_SECOND = 40;

/** Like `playBand`, but the pitch rises steadily, so any moment can be told by ear. */
export async function playRisingBand(page: Page, bpm: number) {
  await page.addInitScript(
    ({ bpm, from, rise }) => {
      window.openedMicrophones = [];
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = new AudioContext();
        const note = ctx.createOscillator();
        note.frequency.setValueAtTime(from, ctx.currentTime);
        note.frequency.linearRampToValueAtTime(from + rise * 100, ctx.currentTime + 100);
        const beat = ctx.createBuffer(1, Math.round((ctx.sampleRate * 60) / bpm), ctx.sampleRate);
        beat.getChannelData(0).forEach((_, i, samples) => {
          samples[i] = 0.8 * Math.exp((-i / ctx.sampleRate) * 10);
        });
        const beats = ctx.createBufferSource();
        beats.buffer = beat;
        beats.loop = true;
        const level = ctx.createGain();
        level.gain.value = 0;
        beats.connect(level.gain);
        const microphone = ctx.createMediaStreamDestination();
        note.connect(level).connect(microphone);
        note.start();
        beats.start();
        window.openedMicrophones.push(...microphone.stream.getTracks());
        return microphone.stream;
      };
    },
    { bpm, from: RISING_FROM_HZ, rise: RISING_HZ_PER_SECOND },
  );
}

/** Listens to whatever the page plays. Call it before opening the page. */
export async function listenToPlayback(page: Page) {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (window.playback?.audio !== this) {
        const ctx = new AudioContext();
        const ear = ctx.createAnalyser();
        ear.fftSize = 8192;
        ctx.createMediaElementSource(this).connect(ear);
        window.playback = { audio: this, ear };
      }
      return play.call(this);
    };
  });
}

/** Which second of a rising band is being heard, going by its pitch. */
export async function secondHeard(page: Page): Promise<number> {
  const hz = await page.evaluate(() => {
    const { ear } = window.playback!;
    const levels = new Float32Array(ear.frequencyBinCount);
    ear.getFloatFrequencyData(levels);
    return (levels.indexOf(Math.max(...levels)) * ear.context.sampleRate) / ear.fftSize;
  });
  return (hz - RISING_FROM_HZ) / RISING_HZ_PER_SECOND;
}

export function isPlaying(page: Page): Promise<boolean> {
  return page.evaluate(() => window.playback !== undefined && !window.playback.audio.paused);
}
