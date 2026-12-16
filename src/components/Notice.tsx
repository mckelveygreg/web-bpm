import { useEffect } from "react";
import styles from "./Notice.module.css";

const SUCCESS_SHOWN_MS = 4000;

export interface NoticeContent {
  message: string;
  /** Successes go by themselves; problems stay until they are dismissed. */
  kind: "progress" | "success" | "problem";
}

interface NoticeProps {
  notice: NoticeContent | null;
  onDismiss: () => void;
}

/** How something went, below whichever screen is showing so it covers nothing. */
export default function Notice({ notice, onDismiss }: NoticeProps) {
  useEffect(() => {
    if (notice?.kind !== "success") return;
    const timer = setTimeout(onDismiss, SUCCESS_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [notice, onDismiss]);

  // The empty region stays, because screen readers only announce changes to it.
  return (
    <div role="status">
      {notice && (
        <div className={styles.notice} data-kind={notice.kind}>
          <p>{notice.message}</p>
          {notice.kind === "problem" && (
            <button type="button" className="poster-button" onClick={onDismiss}>
              OK
            </button>
          )}
        </div>
      )}
    </div>
  );
}
