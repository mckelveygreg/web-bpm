import type { ReactNode } from "react";
import { useSession } from "../hooks/useSession";
import { SessionContext } from "../session-context";

/**
 * Owns the session above the tabs, so changing tab doesn't end it. It updates
 * many times a second; only components that read the session re-render.
 */
export default function SessionProvider({ children }: { children: ReactNode }) {
  return <SessionContext value={useSession()}>{children}</SessionContext>;
}
