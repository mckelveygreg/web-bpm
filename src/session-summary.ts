import { median } from "./median";
import { steadyStretches } from "./steady-stretches";
import type { Session } from "./types";

/** The session's usual tempo as a whole number, leaving out guesses. Null if none was steady. */
export function sessionTempo({ bpmTimeSeries }: Pick<Session, "bpmTimeSeries">): number | null {
  const tempo = median(steadyStretches(bpmTimeSeries).flat().map(({ bpm }) => bpm));
  return tempo === null ? null : Math.round(tempo);
}

/** The name someone gave it, or null when it only has the date it was saved under. */
export function givenName({ name }: Pick<Session, "name">): string | null {
  return /^(Session \d+[\s./-]+\d+[\s./-]+\d+[\s./-]*)?$/.test(name.trim()) ? null : name;
}

export function sessionDate({ createdAt }: Pick<Session, "createdAt">): string {
  return new Date(createdAt).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
