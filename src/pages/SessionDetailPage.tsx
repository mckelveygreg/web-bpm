import { useEffect, useMemo, useState } from "react";
import ConfirmDialog from "../components/ConfirmDialog";
import NotesDialog from "../components/NotesDialog";
import type { NoticeContent } from "../components/Notice";
import PosterWord from "../components/PosterWord";
import StripPlayer from "../components/StripPlayer";
import { useSessionEdits } from "../hooks/useSessionEdits";
import { deleteSession, getSession } from "../services/db";
import type { SessionEdits } from "../services/unsaved-edits";
import { givenName, sessionDate, sessionTempo } from "../session-summary";
import type { Session } from "../types";
import styles from "./SessionDetailPage.module.css";

interface SessionDetailPageProps {
  sessionId: string;
  onNotice: (notice: NoticeContent) => void;
  onDeleted: () => void;
}

export default function SessionDetailPage({ sessionId, onNotice, onDeleted }: SessionDetailPageProps) {
  const [session, setSession] = useState<Session | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [dialog, setDialog] = useState<"notes" | "delete" | null>(null);
  const edits = useSessionEdits(sessionId, onNotice);

  useEffect(() => {
    getSession(sessionId).then(
      (found) => (found ? setSession(found) : setIsMissing(true)),
      () => setIsMissing(true),
    );
  }, [sessionId]);

  const series = session?.bpmTimeSeries;
  const tempo = useMemo(() => series && sessionTempo({ bpmTimeSeries: series }), [series]);

  if (!session || tempo === undefined) {
    return <p role="status" className={styles.missing}>{isMissing && "This session can't be opened."}</p>;
  }

  // Changed here as well as in storage: reading it back would bring new audio, and stop the player.
  const edit = (changes: SessionEdits) => {
    setSession({ ...session, ...changes });
    edits.edit(changes);
  };
  const confirmDelete = async () => {
    try {
      await deleteSession(sessionId);
      edits.discard();
      onDeleted();
    } catch {
      setDialog(null);
      onNotice({ message: "Session not deleted. Try again.", kind: "problem" });
    }
  };

  const { starred = false } = session;
  const name = givenName(session);
  const place = [session.venue, session.genre].filter(Boolean);

  return (
    <div className={styles.session}>
      <div className={styles.head}>
        {tempo !== null && (
          <div className={styles.number} aria-hidden>
            <PosterWord>{String(tempo)}</PosterWord>
          </div>
        )}
        <div className={styles.facts}>
          <h1 className={name ? styles.name : undefined}>{name ?? sessionDate(session)}</h1>
          {name && <p>{sessionDate(session)}</p>}
          <p>{tempo === null ? "No steady tempo" : <>Median <span>{tempo} BPM</span></>}</p>
        </div>
      </div>
      {(place.length > 0 || session.notes) && (
        <div className={styles.details}>
          {place.length > 0 && (
            <p>
              {place.map((words, i) => (
                <span key={i}>{i > 0 && " · "}<span>{words}</span></span>
              ))}
            </p>
          )}
          {session.notes && <p className={styles.notes}>{session.notes}</p>}
        </div>
      )}
      <div className={styles.actions}>
        <button type="button" className="poster-button" onClick={() => setDialog("notes")}>
          Name and notes
        </button>
        <button
          type="button"
          className={`poster-button ${styles.star}`}
          aria-pressed={starred}
          onClick={() => {
            edit({ starred: !starred });
            edits.save();
          }}
        >
          {starred ? "Starred" : "Star"}
        </button>
        <button type="button" className="poster-button" onClick={() => setDialog("delete")}>
          Delete
        </button>
      </div>
      <StripPlayer session={session} />
      {dialog === "notes" && (
        <NotesDialog
          name={name ?? ""}
          notes={session.notes}
          onEdit={edit}
          onClose={() => {
            edits.save();
            setDialog(null);
          }}
        />
      )}
      {dialog === "delete" && (
        <ConfirmDialog
          question="Delete this session for good?"
          action="Delete"
          onConfirm={confirmDelete}
          onCancel={() => setDialog(null)}
        />
      )}
    </div>
  );
}
