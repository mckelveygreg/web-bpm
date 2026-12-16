import type { Session } from "../types";

/** What can be changed once a session is saved. */
export type SessionEdits = Partial<Pick<Session, "name" | "notes" | "starred">>;

// The database can't finish a save while the app is closing. This storage can,
// so edits wait here until the database has them.
const PREFIX = "unsavedEdits:";

export function keepUnsavedEdits(id: string, edits: SessionEdits) {
  try {
    localStorage.setItem(PREFIX + id, JSON.stringify(edits));
  } catch {
    // Full or not allowed. The database still gets them, unless the app closes first.
  }
}

export function forgetUnsavedEdits(id: string) {
  try {
    localStorage.removeItem(PREFIX + id);
  } catch {
    // Not allowed, so there are none.
  }
}

/** Edits the app closed on, by session. */
export function leftoverEdits(): [id: string, edits: SessionEdits][] {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .map((key) => [key.slice(PREFIX.length), JSON.parse(localStorage.getItem(key)!)]);
  } catch {
    return [];
  }
}
