import { memo, useEffect, useMemo, useState } from "react";
import PosterWord from "../components/PosterWord";
import { formatClock } from "../format-clock";
import { getAllSessions } from "../services/db";
import { useCurrentSession } from "../session-context";
import { givenName, sessionDate, sessionTempo } from "../session-summary";
import { TRACE_HEIGHT, TRACE_WIDTH, tempoTrace } from "../tempo-trace";
import type { Session } from "../types";
import styles from "./SessionsPage.module.css";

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
  onOpenSettings: () => void;
}

export default function SessionsPage({ onViewSession, onOpenSettings }: SessionsPageProps) {
  /** Null until they are read. Their audio stays on disk until it is played. */
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  const { isSaving } = useCurrentSession();

  // Again once a session that was being saved is there to show.
  useEffect(() => {
    getAllSessions().then(
      (saved) => {
        setSessions(saved);
        setHasFailed(false);
      },
      () => setHasFailed(true),
    );
  }, [isSaving]);

  return (
    <div className={styles.page}>
      {hasFailed && <p role="status" className={styles.failed}>Saved sessions can't be opened.</p>}
      {sessions?.length === 0 && (
        <div className={styles.empty}>
          <PosterWord>No sessions</PosterWord>
          <p>Go to Live and press Start. When you press Stop, the session is saved here.</p>
        </div>
      )}
      {sessions && sessions.length > 0 && (
        <ul className={styles.list}>
          {sessions.map((session) => (
            <Row key={session.id} session={session} onView={onViewSession} />
          ))}
        </ul>
      )}

      <div className={styles.foot}>
        <button type="button" className={`poster-button ${styles.end}`} onClick={onOpenSettings}>
          Settings
        </button>
      </div>
    </div>
  );
}
