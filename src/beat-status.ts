import { driftInWords } from "./drift";

export type BeatStatus = "Steady" | "Still settling" | "Listening";

interface Beat {
  bpm: number | null;
  /** Never true without a tempo. */
  isSteady: boolean;
  targetBpm: number | null;
}

/** The state of the beat and the drift, in words. A guess can be far off, so it gets no drift. */
export function beatInWords({ bpm, isSteady, targetBpm }: Beat): {
  status: BeatStatus;
  drift: string | null;
} {
  if (isSteady) return { status: "Steady", drift: driftInWords(bpm, targetBpm) };
  return { status: bpm === null ? "Listening" : "Still settling", drift: null };
}
