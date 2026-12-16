import { useEffect } from "react";
import { loadUpdate, useIsUpdateReady } from "../services/pwaUpdate";
import { useCurrentSession } from "../session-context";

interface UpdateLoaderProps {
  /** Something is on screen that a reload would interrupt or lose. */
  isBusy: boolean;
}

/** Reloads into a newer version as soon as that interrupts nothing. */
export default function UpdateLoader({ isBusy }: UpdateLoaderProps) {
  const { isStarting, isActive, isSaving } = useCurrentSession();
  const canLoad = useIsUpdateReady() && !isBusy && !isStarting && !isActive && !isSaving;

  useEffect(() => {
    if (canLoad) loadUpdate();
  }, [canLoad]);

  return null;
}
