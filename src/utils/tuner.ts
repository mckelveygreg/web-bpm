import { createYin } from "./yin";

export type Accidental = "♯" | "♭";

const NOTE_NAMES = [
  "C", "C♯", "D", "D♯", "E", "F",
  "F♯", "G", "G♯", "A", "A♯", "B",
] as const;

const A4_HZ = 440;
const A4_MIDI = 69;
const LOWEST_HZ = 20;
const HIGHEST_HZ = 5000;

/** A reading is the middle pitch of this many, so one misheard window changes nothing. */
const READINGS_HELD = 5;
/** Pitches needed among those before a note shows, so a stray one in noise does not. */
const MIN_PITCHES = 2;
/** Semitones from the named note before renaming it; past halfway, so the name cannot flicker. */
const RENAME_DISTANCE = 0.55;

/** Cents from the note that count as in tune. */
export const IN_TUNE_CENTS = 5;
/** A note already in tune stays so until this far out, so the display cannot flicker. */
const OUT_OF_TUNE_CENTS = 8;

/** How often to call `read`. */
export const READINGS_PER_SECOND = 20;

export interface TunerReading {
  note: string;
  octave: number;
  frequency: number;
  /** How far the pitch is from the named note. */
  cents: number;
  isInTune: boolean;
}

/** Names the note in the latest `bufferSize` samples of a live signal. */
export function createTuner(bufferSize: number, sampleRate: number) {
  const yin = createYin(bufferSize, sampleRate);
  const recent: (number | null)[] = [];
  let named: number | null = null;
  let isInTune = false;

  const steadyHz = (latest: number | null): number | null => {
    recent.push(latest);
    if (recent.length > READINGS_HELD) recent.shift();
    const pitches = recent.filter((hz) => hz !== null).sort((a, b) => a - b);
    return pitches.length < MIN_PITCHES ? null : pitches[pitches.length >> 1]!;
  };

  return {
    read(buffer: Float32Array): TunerReading | null {
      const heard = yin(buffer);
      const inRange = heard !== null && heard >= LOWEST_HZ && heard <= HIGHEST_HZ;
      const hz = steadyHz(inRange ? heard : null);
      if (hz === null) {
        named = null;
        isInTune = false;
        return null;
      }

      const pitch = A4_MIDI + 12 * Math.log2(hz / A4_HZ);
      if (named === null || Math.abs(pitch - named) > RENAME_DISTANCE) {
        named = Math.round(pitch);
        isInTune = false;
      }
      const cents = Math.round((pitch - named) * 100);
      isInTune = Math.abs(cents) <= (isInTune ? OUT_OF_TUNE_CENTS : IN_TUNE_CENTS);
      return {
        note: NOTE_NAMES[named % 12]!,
        octave: Math.floor(named / 12) - 1,
        frequency: Math.round(hz * 10) / 10,
        cents,
        isInTune,
      };
    },
  };
}

/** A note's name with the sign spelled out, as it is said. */
export function noteInWords(letter: string, accidental: Accidental | null): string {
  if (accidental === null) return letter;
  return `${letter} ${accidental === "♯" ? "sharp" : "flat"}`;
}
