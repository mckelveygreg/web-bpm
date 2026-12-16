import { useEffect, useRef } from "react";
import styles from "./ConfirmDialog.module.css";

interface ConfirmDialogProps {
  question: string;
  /** The word on the button that goes ahead. */
  action: string;
  onConfirm: () => void;
  /** Closed without going ahead. */
  onCancel: () => void;
}

/** Asks before something that can't be undone. It is open for as long as it is rendered. */
export default function ConfirmDialog({ question, action, onConfirm, onCancel }: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-label={question}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <p>{question}</p>
      <div className={styles.buttons}>
        <button type="button" className="poster-button" onClick={onCancel}>
          Keep
        </button>
        <button type="button" className={`poster-button ${styles.action}`} onClick={onConfirm}>
          {action}
        </button>
      </div>
    </dialog>
  );
}
