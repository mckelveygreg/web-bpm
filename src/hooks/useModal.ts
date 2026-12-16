import { useEffect, useRef, type RefObject } from "react";

/** Shows a dialog over everything else for as long as it is rendered. */
export function useModal(): RefObject<HTMLDialogElement | null> {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return dialogRef;
}
