import { useCallback, useEffect, useState } from "react";
import ConfirmDialog from "../components/ConfirmDialog";
import { rememberRecordingChoice, rememberedRecordingChoice } from "../recording-choice";
import {
  deleteUnstarredSessions,
  getAllSessions,
  getSessionsStorageBreakdown,
} from "../services/db";
import { checkForUpdate, useIsUpdateReady } from "../services/pwaUpdate";
import { useCurrentSession } from "../session-context";
import styles from "./SettingsPage.module.css";

const SOURCE_URL = "https://github.com/mckelveygreg/web-bpm";

function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  const i = bytes && Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

const countOf = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

export default function SettingsPage() {
  return (
    <div className={styles.page}>
      <RecordingSection />
      <StorageSection />
      <AppSection />
    </div>
  );
}

function RecordingSection() {
  const { isActive, isRecordingAudio } = useCurrentSession();
  const [recordsAudio, setRecordsAudio] = useState(rememberedRecordingChoice);

  const toggleRecording = () => {
    rememberRecordingChoice(!recordsAudio);
    setRecordsAudio(!recordsAudio);
  };

  return (
    <section className={styles.section}>
        <button
          type="button"
          role="switch"
          aria-checked={recordsAudio}
          aria-label="Record audio"
          className={`poster-button ${styles.recording}`}
          onClick={toggleRecording}
        >
          <span>Record audio</span>
          <span className={styles.big} data-outlined={!recordsAudio || undefined}>
            {recordsAudio ? "On" : "Off"}
          </span>
        </button>
        <p role="status" className={styles.note}>
          {isActive &&
            recordsAudio !== isRecordingAudio &&
            (recordsAudio
              ? "This session has no audio. On from the next session."
              : "This session is still recording. Off from the next session.")}
        </p>
    </section>
  );
}

interface Stored {
  count: number;
  unstarredIds: string[];
  totalBytes: number;
}

function StorageSection() {
  const { isSaving } = useCurrentSession();
  /** Null until it is read. */
  const [stored, setStored] = useState<Stored | null>(null);
  const [problem, setProblem] = useState("");
  /** The sessions that were counted in the question, so that no later one goes with them. */
  const [deleting, setDeleting] = useState<string[] | null>(null);

  const load = useCallback(async () => {
    try {
      const [sessions, { totalBytes }] = await Promise.all([
        getAllSessions(),
        getSessionsStorageBreakdown(),
      ]);
      const unstarredIds = sessions.filter(({ starred }) => !starred).map(({ id }) => id);
      setStored({ count: sessions.length, unstarredIds, totalBytes });
    } catch {
      setProblem("Saved sessions can't be opened.");
    }
  }, []);

  // Again once a session that was being saved is there to count.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- it sets state only after the database answers
    void load();
  }, [load, isSaving]);

  const confirmDelete = async () => {
    setDeleting(null);
    setProblem("");
    try {
      await deleteUnstarredSessions(deleting ?? []);
    } catch {
      setProblem("The sessions weren't deleted. Try again.");
      return;
    }
    await load();
  };

  return (
    <section className={styles.section}>
      {stored && (
        <>
          <p>
            <span className={styles.big}>{formatBytes(stored.totalBytes)}</span>{" "}
            <span className={styles.beside}>in {countOf(stored.count, "session")}</span>
          </p>
          {stored.unstarredIds.length > 0 && (
            <button
              type="button"
              className={`poster-button ${styles.delete}`}
              onClick={() => setDeleting(stored.unstarredIds)}
            >
              Delete unstarred
            </button>
          )}
        </>
      )}
      <p role="status" className={styles.note}>{problem}</p>

      {deleting && (
        <ConfirmDialog
          question={`Delete ${countOf(deleting.length, "unstarred session")} for good?`}
          action="Delete"
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}

function AppSection() {
  const { isActive } = useCurrentSession();
  const isUpdateReady = useIsUpdateReady();
  const [isChecking, setIsChecking] = useState(false);
  const [result, setResult] = useState("");

  const check = async () => {
    setIsChecking(true);
    try {
      await checkForUpdate();
      setResult("This is the latest version.");
    } catch {
      setResult("Couldn't update. Check your connection and try again.");
    }
    setIsChecking(false);
  };

  let status = result;
  if (isChecking) status = "Looking for an update";
  if (isUpdateReady) status = isActive ? "Update ready. It loads after this session." : "Updating";

  return (
    <section className={styles.section}>
      <p>
        Version {__APP_VERSION__} ({__COMMIT_SHA__})
      </p>
      <p role="status" className={styles.note}>{status}</p>
      <div className={styles.links}>
        <button
          type="button"
          className="poster-button"
          onClick={check}
          disabled={isChecking || isUpdateReady}
        >
          Check for update
        </button>
        <a className="poster-button" href={SOURCE_URL} target="_blank" rel="noreferrer">
          Source on GitHub
        </a>
      </div>
    </section>
  );
}
