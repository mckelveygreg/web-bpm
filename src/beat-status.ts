export interface BeatStatus {
  label: "Steady" | "Still settling" | "Listening";
  color: string;
}

export function beatStatus(bpm: number | null, isStable: boolean): BeatStatus {
  if (bpm === null) return { label: "Listening", color: "#f44336" };
  if (isStable) return { label: "Steady", color: "#4caf50" };
  return { label: "Still settling", color: "#ff9800" };
}
