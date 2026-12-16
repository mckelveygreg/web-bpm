import PosterWord from "../components/PosterWord";
import ReferenceTones from "../components/ReferenceTones";
import TunerGauge from "../components/TunerGauge";
import { usePitchDetector } from "../hooks/usePitchDetector";
import { useReferenceTone } from "../hooks/useReferenceTone";
import { noteInWords, type Accidental, type TunerReading } from "../utils/tuner";
import styles from "./TunerPage.module.css";

/** The tuner names every note between two letters as a sharp. */
function splitNote({ note }: TunerReading): { letter: string; accidental: Accidental | null } {
  return { letter: note[0]!, accidental: note.length > 1 ? "♯" : null };
}

function tuningWords({ cents, isInTune }: TunerReading) {
  if (isInTune) return { shown: "In tune", spoken: "in tune" };
  // Spoken without "flat" or "sharp", which would sound like part of the note's name.
  return cents < 0
    ? { shown: `${-cents} cents flat`, spoken: "too low" }
    : { shown: `${cents} cents sharp`, spoken: "too high" };
}

export default function TunerPage() {
  const tone = useReferenceTone();
  // The microphone would hear the tone, and the tuner would call it in tune.
  const { state, problem, reading, retry } = usePitchDetector(tone.playing !== null);

  let word: { text: string; accidental: Accidental | null };
  let spoken = "";
  if (reading) {
    const { letter, accidental } = splitNote(reading);
    word = { text: letter, accidental };
    spoken = `${noteInWords(letter, accidental)}, ${tuningWords(reading).spoken}`;
  } else if (tone.playing) word = { text: tone.playing, accidental: tone.accidental };
  else word = { text: state === "opening" ? "Tuner" : "Play", accidental: null };

  return (
    <div className={styles.tuner}>
      {state === "failed" ? (
        <button type="button" className={styles.word} onClick={retry}>
          <PosterWord>Try again</PosterWord>
        </button>
      ) : (
        <div className={styles.word}>
          <PosterWord accidental={word.accidental} isOutlined={!reading?.isInTune}>
            {word.text}
          </PosterWord>
        </div>
      )}

      <div className={problem ? styles.problem : styles.line}>
        <p role="status">
          {reading ? (
            <span className="visually-hidden">{spoken}</span>
          ) : state === "opening" ? (
            "Waiting for the microphone"
          ) : (
            (problem ?? (tone.playing ? "Not listening" : "Listening"))
          )}
        </p>
        {reading && (
          <>
            <p>{tuningWords(reading).shown}</p>
            <p className={styles.pitch}>
              {`${reading.note.replace("♯", "#")}${reading.octave} · ${reading.frequency} Hz`}
            </p>
          </>
        )}
      </div>

      {state !== "failed" && <TunerGauge cents={reading?.cents ?? null} />}

      <ReferenceTones
        playing={tone.playing}
        accidental={tone.accidental}
        onToggle={tone.toggle}
        onAccidental={tone.changeAccidental}
      />
    </div>
  );
}
