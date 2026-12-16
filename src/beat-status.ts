export interface BeatStatus {
  label: "Locked" | "Settling" | "Listening";
  color: string;
}

export function beatStatus(bpm: number | null, isStable: boolean): BeatStatus {
  if (bpm === null) return { label: "Listening", color: "#f44336" };
  if (isStable) return { label: "Locked", color: "#4caf50" };
  return { label: "Settling", color: "#ff9800" };
}
