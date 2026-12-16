import { useLayoutEffect, useRef } from "react";
import styles from "./PosterWord.module.css";

interface PosterWordProps {
  children: string;
  /** Drawn in outline, for something not settled yet. Say so in words too. */
  isOutlined?: boolean;
}

/** A word or number as wide as its parent allows, never stretched. */
export default function PosterWord({ children, isOutlined = false }: PosterWordProps) {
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
  }, [children]);

  return (
    <span className={styles.box}>
      <span
        ref={wordRef}
        className={styles.word}
        data-outlined={isOutlined || undefined}
        data-descends={/[gjpqy]/.test(children) || undefined}
      >
        {children}
      </span>
    </span>
  );
}
