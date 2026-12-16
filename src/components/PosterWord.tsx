import { useLayoutEffect, useRef } from "react";
import type { Accidental } from "../utils/tuner";
import styles from "./PosterWord.module.css";

/** League Gothic has no sharp or flat, so these are drawn to match it. */
const ACCIDENTALS: Record<Accidental, { width: number; path: string }> = {
  "♯": {
    width: 30,
    path:
      "M6 4h5v13.1L19 14.9V0h5v13.6L30 12v7l-6 1.6v10L30 29v7l-6 1.6V48h-5v-9.1L11 41.1V52H6V42.4L0 44v-7l6-1.6v-10L0 27v-7l6-1.6Z" +
      "M11 24.1v10L19 31.9v-10Z",
  },
  "♭": {
    width: 23,
    path: "M0 0h6v24C10 19 23 19 23 31 23 41 10 47 0 52ZM6 31v12C11 40 16 37 16 32 16 27 9 27 6 31Z",
  },
};

interface PosterWordProps {
  children: string;
  /** Drawn after a note's letter. */
  accidental?: Accidental | null;
  /** Drawn in outline, for something not settled yet. Say so in words too. */
  isOutlined?: boolean;
}

/** A word or number as wide as its parent allows, never stretched. */
export default function PosterWord({
  children,
  accidental = null,
  isOutlined = false,
}: PosterWordProps) {
  const wordRef = useRef<HTMLSpanElement>(null);

  // The stylesheet does the sizing, so only a new word needs measuring.
  useLayoutEffect(() => {
    const measure = () => {
      const word = wordRef.current;
      if (!word?.offsetWidth) return;
      const widthInEms = word.offsetWidth / parseFloat(getComputedStyle(word).fontSize);
      word.style.setProperty("--width-in-ems", String(widthInEms));
    };
    measure();
    // The first measurement may have been of the fallback font.
    document.fonts?.load('1em "League Gothic"').then(measure, () => {});
  }, [children, accidental]);

  const sign = accidental && ACCIDENTALS[accidental];

  return (
    <span className={styles.box}>
      <span
        ref={wordRef}
        className={styles.word}
        data-outlined={isOutlined || undefined}
        data-descends={/[gjpqy]/.test(children) || undefined}
      >
        {children}
        {sign && (
          <>
            <svg
              className={styles.accidental}
              viewBox={`0 0 ${sign.width} 52`}
              style={{ width: `${sign.width / 100}em` }}
              aria-hidden
            >
              <path d={sign.path} fillRule="evenodd" />
            </svg>
            <span className="visually-hidden">{accidental}</span>
          </>
        )}
      </span>
    </span>
  );
}
