import { memo, useCallback, useEffect, useMemo, useState } from "react";
import ConfirmDialog from "../components/ConfirmDialog";
import PosterWord from "../components/PosterWord";
import { formatClock } from "../format-clock";
import {
  deleteUnstarredSessions,
  getAllSessions,
  getSessionsStorageBreakdown,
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
}

const Row = memo(function Row({ session, onView }: RowProps) {
  const tempo = useMemo(() => sessionTempo(session), [session]);
  const trace = useMemo(() => tempoTrace(session.bpmTimeSeries), [session]);
  const name = givenName(session);

  return (
    <li className={styles.row}>
      <button type="button" className={`poster-button ${styles.open}`} onClick={() => onView(session.id)}>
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
        <span className={`${styles.facts} ${styles.more}`}>
          <span>{formatClock(session.duration)}</span>
          {session.audioBlob && <span>Audio</span>}
          {session.starred && <span className={styles.end}>Starred</span>}
        </span>
      </button>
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
  /** What to delete once it is confirmed. */
  const [deleting, setDeleting] = useState<"unstarred" | null>(null);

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

  const confirmDelete = async () => {
    await deleteUnstarredSessions();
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
            <Row key={session.id} session={session} onView={onViewSession} />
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
          question={`Delete ${unstarred} unstarred session${unstarred === 1 ? "" : "s"} for good?`}
          action="Delete"
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
