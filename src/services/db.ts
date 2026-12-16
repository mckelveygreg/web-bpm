import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Session } from "../types";
import { forgetUnsavedEdits, leftoverEdits, type SessionEdits } from "./unsaved-edits";

interface WebBpmDB extends DBSchema {
  sessions: {
    key: string;
    value: Session;
    indexes: {
      "by-created": Date;
    };
  };
}

const DB_NAME = "web-bpm";
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<WebBpmDB>> | null = null;

function getDb(): Promise<IDBPDatabase<WebBpmDB>> {
  if (!dbPromise) {
    dbPromise = openDB<WebBpmDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const store = db.createObjectStore("sessions", { keyPath: "id" });
        store.createIndex("by-created", "createdAt");
      },
    }).then(async (db) => {
      await saveLeftoverEdits(db);
      return db;
    });
  }
  return dbPromise;
}

export async function saveSession(session: Session): Promise<void> {
  const db = await getDb();
  await db.put("sessions", session);
}

export async function getAllSessions(): Promise<Session[]> {
  const db = await getDb();
  const sessions = await db.getAllFromIndex("sessions", "by-created");
  return sessions.reverse();
}

export async function getSession(id: string): Promise<Session | undefined> {
  const db = await getDb();
  return db.get("sessions", id);
}

export async function deleteSession(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("sessions", id);
}

/**
 * Changes only what is given. It reads and writes in one transaction, so edits
 * close together can't undo each other, and one that fails leaves the session as it was.
 */
export async function editSession(id: string, edits: SessionEdits): Promise<void> {
  const isSaved = await applyEdits(await getDb(), id, edits);
  if (!isSaved) throw new Error("This session is no longer saved");
}

/** False if there is no such session. */
async function applyEdits(
  db: IDBPDatabase<WebBpmDB>,
  id: string,
  edits: SessionEdits,
): Promise<boolean> {
  const tx = db.transaction("sessions", "readwrite");
  const session = await tx.store.get(id);
  if (!session) return false;
  await Promise.all([tx.store.put({ ...session, ...edits }), tx.done]);
  return true;
}

/** Finishes what the app closed on, before anything is read. */
async function saveLeftoverEdits(db: IDBPDatabase<WebBpmDB>): Promise<void> {
  for (const [id, edits] of leftoverEdits()) {
    try {
      await applyEdits(db, id, edits);
      forgetUnsavedEdits(id);
    } catch {
      // They stay for next time, and the sessions still open.
    }
  }
}

/** Deletes these sessions together, except any that have been starred since they were listed. */
export async function deleteUnstarredSessions(ids: string[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction("sessions", "readwrite");
  await Promise.all([
    ...ids.map(async (id) => {
      const session = await tx.store.get(id);
      if (session && !session.starred) await tx.store.delete(id);
    }),
    tx.done,
  ]);
}

export async function getSessionsStorageBreakdown(): Promise<{
  totalBytes: number;
  sessionCount: number;
  audioBytes: number;
  audioCount: number;
}> {
  const db = await getDb();
  const all = await db.getAll("sessions");
  let totalBytes = 0;
  let audioBytes = 0;
  let audioCount = 0;
  for (const s of all) {
    // Rough estimate: JSON size of metadata + time series
    const metaSize = new Blob([JSON.stringify({ ...s, audioBlob: undefined })]).size;
    const blobSize = s.audioBlob?.size ?? 0;
    totalBytes += metaSize + blobSize;
    if (blobSize > 0) {
      audioBytes += blobSize;
      audioCount++;
    }
  }
  return { totalBytes, sessionCount: all.length, audioBytes, audioCount };
}
