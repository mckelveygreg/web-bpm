/// <reference lib="dom" />
import type { Page } from "@playwright/test";

/** As main saved it before the redesign: no target or settling on its readings. */
export const oldSession = {
  id: "old",
  name: "Barn dance",
  venue: "The Old Mill",
  genre: "Old-time",
  notes: "Second tune ran away from us",
  createdAt: new Date(2026, 4, 9, 19, 30),
  duration: 240_000,
  targetBpm: 112,
  bpmTimeSeries: Array.from({ length: 239 }, (_, i) => ({
    timestamp: (i + 1) * 1000,
    bpm: i < 5 ? null : 112 + Math.round(i / 6) / 10,
    confidence: 0.9,
  })),
};

/** Puts sessions in storage the way an earlier version of the app did, with this many seconds of audio. */
export async function store(page: Page, sessions: object[], audioSeconds = 0) {
  // A page of this site that doesn't run the app, so that nothing else opens the storage.
  await page.goto("./fonts/league-gothic.LICENSE.txt");
  await page.evaluate(
    async ({ sessions, audioSeconds }) => {
      // The smallest file that plays: a quiet hum at 8000 one-byte samples a second.
      const hum = Uint8Array.from({ length: audioSeconds * 8000 }, (_, i) => 128 + 8 * Math.sin(i / 8));
      const header = new Uint32Array([
        0x46464952, 36 + hum.length, 0x45564157, 0x20746d66, 16, 0x00010001, 8000, 8000, 0x00080001,
        0x61746164, hum.length,
      ]);
      const audioBlob = audioSeconds > 0 ? new Blob([header, hum], { type: "audio/wav" }) : undefined;

      const opening = indexedDB.open("web-bpm", 1);
      opening.onupgradeneeded = () => {
        const store = opening.result.createObjectStore("sessions", { keyPath: "id" });
        store.createIndex("by-created", "createdAt");
      };
      await new Promise((resolve) => (opening.onsuccess = resolve));
      const saving = opening.result.transaction("sessions", "readwrite");
      for (const session of sessions) {
        saving.objectStore("sessions").put(audioBlob ? { ...session, audioBlob } : session);
      }
      await new Promise((resolve) => (saving.oncomplete = resolve));
      opening.result.close();
    },
    { sessions, audioSeconds },
  );
}
