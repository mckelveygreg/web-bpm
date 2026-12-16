import { useState } from "react";
import { useModal } from "../hooks/useModal";
import type { SessionEdits } from "../services/unsaved-edits";
import styles from "./NotesDialog.module.css";

interface NotesDialogProps {
  name: string;
  notes: string;
  /** Called at every keystroke, so nothing typed waits for Done. */
  onEdit: (edits: SessionEdits) => void;
  onClose: () => void;
}

/** Where a session gets its name and notes. It is open for as long as it is rendered. */
export default function NotesDialog({ name, notes, onEdit, onClose }: NotesDialogProps) {
  const dialogRef = useModal();
  // Kept as typed, even if it looks like an automatic name on the way.
  const [typedName, setTypedName] = useState(name);

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-label="Name and notes"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onClose();
        }}
      >
        <label>
          Name
          <input
            value={typedName}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => {
              setTypedName(e.target.value);
              onEdit({ name: e.target.value });
            }}
          />
        </label>
        <label>
          Notes
          <textarea rows={4} value={notes} onChange={(e) => onEdit({ notes: e.target.value })} />
        </label>
        <button type="submit" className={`poster-button ${styles.done}`}>
          Done
        </button>
      </form>
    </dialog>
  );
}
