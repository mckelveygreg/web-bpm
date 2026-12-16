import { useEffect, useMemo, useState } from "react";
import PosterWord from "../components/PosterWord";
import StripPlayer from "../components/StripPlayer";
import { getSession } from "../services/db";
import { givenName, sessionDate, sessionTempo } from "../session-summary";
import type { Session } from "../types";
import styles from "./SessionDetailPage.module.css";

export default function SessionDetailPage({ sessionId }: { sessionId: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isMissing, setIsMissing] = useState(false);

  useEffect(() => {
    getSession(sessionId).then(
      (found) => (found ? setSession(found) : setIsMissing(true)),
      () => setIsMissing(true),
    );
  }, [sessionId]);

  const tempo = useMemo(() => session && sessionTempo(session), [session]);

  if (!session) {
    return <p role="status" className={styles.missing}>{isMissing && "This session can't be opened."}</p>;
  }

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
      <StripPlayer session={session} />
    </div>
  );
}
