import { useCallback, useEffect, useRef } from "react";
import type { NoticeContent } from "../components/Notice";
import { editSession } from "../services/db";
import { forgetUnsavedEdits, keepUnsavedEdits, type SessionEdits } from "../services/unsaved-edits";

/** A pause in typing this long saves what was typed. */
const PAUSE_MS = 400;

interface SavedEdits {
  /** Keeps an edit, to be saved at the next pause. */
  edit: (edits: SessionEdits) => void;
  /** Saves now whatever isn't saved yet. */
  save: () => void;
  /** Forgets whatever isn't saved yet. */
  discard: () => void;
}

/** Saves edits to a session, including on leaving the screen or the app, and explains a failure. */
export function useSessionEdits(id: string, onNotice: (notice: NoticeContent) => void): SavedEdits {
  const latestRef = useRef<SessionEdits>({});
  const unsavedRef = useRef<SessionEdits>({});
  const hasFailedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const save = useCallback(() => {
    clearTimeout(timerRef.current);
    const edits = unsavedRef.current;
    if (Object.keys(edits).length === 0) return;
    unsavedRef.current = {};
    const sent = latestRef.current;
    // Sent without waiting for an earlier save, so that leaving always sends
    // everything before the list is read. The database keeps them in order.
    editSession(id, edits).then(
      () => {
        const isAllSaved =
          latestRef.current === sent && Object.keys(unsavedRef.current).length === 0;
        if (isAllSaved) forgetUnsavedEdits(id);
        if (hasFailedRef.current) onNotice({ message: "Changes saved", kind: "success" });
        hasFailedRef.current = false;
      },
      () => {
        // Tried again with the next save, unless it has been changed since.
        const latest = latestRef.current;
        const stillWanted = Object.entries(edits).filter(
          ([field, value]) => latest[field as keyof SessionEdits] === value,
        );
        unsavedRef.current = { ...Object.fromEntries(stillWanted), ...unsavedRef.current };
        hasFailedRef.current = true;
        onNotice({
          message: "Changes not saved. This device may be out of space.",
          kind: "problem",
        });
      },
    );
  }, [id, onNotice]);

  const edit = useCallback(
    (edits: SessionEdits) => {
      latestRef.current = { ...latestRef.current, ...edits };
      unsavedRef.current = { ...unsavedRef.current, ...edits };
      keepUnsavedEdits(id, latestRef.current);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(save, PAUSE_MS);
    },
    [id, save],
  );

  const discard = useCallback(() => {
    clearTimeout(timerRef.current);
    latestRef.current = {};
    unsavedRef.current = {};
    forgetUnsavedEdits(id);
  }, [id]);

  useEffect(() => {
    const saveIfHidden = () => {
      if (document.hidden) save();
    };
    // Phones can close a hidden app without another word.
    document.addEventListener("visibilitychange", saveIfHidden);
    window.addEventListener("pagehide", save);
    return () => {
      document.removeEventListener("visibilitychange", saveIfHidden);
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [save]);

  return { edit, save, discard };
}
