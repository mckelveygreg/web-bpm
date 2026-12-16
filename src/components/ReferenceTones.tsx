import { LETTERS, type Letter } from "../hooks/useReferenceTone";
import { noteInWords, type Accidental } from "../utils/tuner";
import styles from "./ReferenceTones.module.css";

const ACCIDENTALS: [string, Accidental | null][] = [
  ["Flat", "♭"],
  ["Natural", null],
  ["Sharp", "♯"],
];

interface ReferenceTonesProps {
  playing: Letter | null;
  accidental: Accidental | null;
  onToggle: (letter: Letter) => void;
  onAccidental: (accidental: Accidental | null) => void;
}

export default function ReferenceTones({
  playing,
  accidental,
  onToggle,
  onAccidental,
}: ReferenceTonesProps) {
  const choice = (words: string, isChosen: boolean, onClick: () => void) => (
    <button
      key={words}
      type="button"
      className={`poster-button ${isChosen ? "poster-button-solid" : ""}`}
      aria-pressed={isChosen}
      onClick={onClick}
    >
      {words}
    </button>
  );

  return (
    <section className={styles.tones} aria-labelledby="reference-tones">
      <h2 id="reference-tones" className={styles.title}>
        {playing ? `Playing ${noteInWords(playing, accidental)}` : "Reference tones"}
      </h2>
      <div className={styles.row}>
        {LETTERS.map((letter) => choice(letter, letter === playing, () => onToggle(letter)))}
      </div>
      <div className={styles.row}>
        {ACCIDENTALS.map(([words, sign]) =>
          choice(words, sign === accidental, () => onAccidental(sign)),
        )}
      </div>
    </section>
  );
}
