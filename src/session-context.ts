import { createContext, use } from "react";
import type { UseSessionReturn } from "./hooks/useSession";

export const SessionContext = createContext<UseSessionReturn | null>(null);

/** The one session shared by every tab. */
export function useCurrentSession(): UseSessionReturn {
  const session = use(SessionContext);
  if (!session) throw new Error("useCurrentSession needs a SessionProvider above it");
  return session;
}
