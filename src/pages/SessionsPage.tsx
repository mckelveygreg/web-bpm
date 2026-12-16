import { memo, useCallback, useEffect, useMemo, useState } from "react";
import ConfirmDialog from "../components/ConfirmDialog";
import PosterWord from "../components/PosterWord";
import { formatClock } from "../format-clock";
import {
  deleteSession,
  deleteUnstarredSessions,
  getAllSessions,
  getSessionsStorageBreakdown,
  toggleSessionStarred,
} from "../services/db";
import { givenName, sessionDate, sessionTempo } from "../session-summary";
import { TRACE_HEIGHT, TRACE_WIDTH, tempoTrace } from "../tempo-trace";
import type { Session } from "../types";
import styles from "./SessionsPage.module.css";

function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  const i = bytes && Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

interface RowProps {
  session: Session;
  onView: (id: string) => void;
  onToggleStar: (id: string) => void;
  onDelete: (id: string) => void;
}

const Row = memo(function Row({ session, onView, onToggleStar, onDelete }: RowProps) {
  const { id, starred = false } = session;
  const tempo = useMemo(() => sessionTempo(session), [session]);
  const trace = useMemo(() => tempoTrace(session.bpmTimeSeries), [session]);
  const name = givenName(session);

  return (
    <li className={styles.row}>
      <button type="button" className={`poster-button ${styles.open}`} onClick={() => onView(id)}>
        <span className={styles.tempo}>
          {tempo === null ? <span className={styles.none}>No steady tempo</span> : <>{tempo} <span className="visually-hidden">BPM</span></>}
        </span>
        <svg
          className={styles.trace}
          viewBox={`0 0 ${TRACE_WIDTH} ${TRACE_HEIGHT}`}
          preserveAspectRatio="none"
          aria-hidden
        >
          <path d={trace} />
        </svg>
        <span className={styles.facts}>
          {name && <span className={styles.name}>{name}</span>}
          <span>{sessionDate(session)}</span>
        </span>
      </button>
      <div className={styles.actions}>
        <span>{formatClock(session.duration)}</span>
        {session.audioBlob && <span>Audio</span>}
        <button
          type="button"
          className={`poster-button ${styles.end}`}
          aria-pressed={starred}
          onClick={() => onToggleStar(id)}
        >
          {starred ? "Starred" : "Star"}
        </button>
        <button type="button" className="poster-button" onClick={() => onDelete(id)}>
          Delete
        </button>
      </div>
    </li>
  );
});

interface SessionsPageProps {
  onViewSession: (id: string) => void;
}

export default function SessionsPage({ onViewSession }: SessionsPageProps) {
  /** Null until they are read. Their audio stays on disk until it is played. */
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [totalBytes, setTotalBytes] = useState(0);
  const [hasFailed, setHasFailed] = useState(false);
  /** What to delete once it is confirmed: one session, or every unstarred one. */
  const [deleting, setDeleting] = useState<string | "unstarred" | null>(null);

  const load = useCallback(async () => {
    try {
      const [all, storage] = await Promise.all([getAllSessions(), getSessionsStorageBreakdown()]);
      setSessions(all);
      setTotalBytes(storage.totalBytes);
    } catch {
      setHasFailed(true);
    }
  }, []);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- it sets state only after the database answers
    void load();
  }, [load]);

  const toggleStar = useCallback(
    async (id: string) => {
      await toggleSessionStarred(id);
      await load();
    },
    [load],
  );

  const confirmDelete = async () => {
    if (deleting === "unstarred") await deleteUnstarredSessions();
    else if (deleting) await deleteSession(deleting);
    setDeleting(null);
    await load();
  };

  if (hasFailed) {
    return <p role="status" className={styles.failed}>Saved sessions can't be opened.</p>;
  }
  if (!sessions) return null;

  const unstarred = sessions.filter(({ starred }) => !starred).length;

  return (
    <div className={styles.page}>
      {sessions.length === 0 ? (
        <div className={styles.empty}>
          <PosterWord>No sessions</PosterWord>
          <p>Go to Live and press Start. When you press Stop, the session is saved here.</p>
        </div>
      ) : (
        <ul className={styles.list}>
          {sessions.map((session) => (
            <Row
              key={session.id}
              session={session}
              onView={onViewSession}
              onToggleStar={toggleStar}
              onDelete={setDeleting}
            />
          ))}
        </ul>
      )}

      {sessions.length > 0 && (
        <div className={styles.foot}>
          <span>{formatBytes(totalBytes)} used</span>
          {unstarred > 0 && (
            <button
              type="button"
              className={`poster-button ${styles.end}`}
              onClick={() => setDeleting("unstarred")}
            >
              Delete unstarred
            </button>
          )}
        </div>
      )}

      {deleting && (
        <ConfirmDialog
          question={
            deleting === "unstarred"
              ? `Delete ${unstarred} unstarred session${unstarred === 1 ? "" : "s"} for good?`
              : "Delete this session for good?"
          }
          action="Delete"
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
