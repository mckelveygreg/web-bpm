export type BeatStatus = "Steady" | "Still settling" | "Listening";

export function beatStatus(bpm: number | null, isStable: boolean): BeatStatus {
  if (bpm === null) return "Listening";
  return isStable ? "Steady" : "Still settling";
}
