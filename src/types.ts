export interface BpmDataPoint {
  timestamp: number;
  bpm: number | null;
  confidence: number;
  /** The tempo was still a guess. Missing on steady readings and in older sessions. */
  isSettling?: boolean;
  /**
   * The target at this moment, null if there was none. Missing in older
   * sessions, which had one target throughout: the session's.
   */
  targetBpm?: number | null;
}

export interface Session {
  id: string;
  name: string;
  venue: string;
  genre: string;
  notes: string;
  createdAt: Date;
  duration: number;
  /** The target when the session ended. */
  targetBpm: number | null;
  bpmTimeSeries: BpmDataPoint[];
  audioBlob?: Blob;
  starred?: boolean;
}
