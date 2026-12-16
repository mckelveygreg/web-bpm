/// <reference lib="dom" />
import type { Page } from "@playwright/test";

declare global {
  interface Window {
    openedMicrophones: MediaStreamTrack[];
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
