import styles from "./TunerGauge.module.css";

const WIDEST_CENTS = 50;

interface TunerGaugeProps {
  /** How far the note is from in tune, or null without one. */
  cents: number | null;
}

/** A bar growing from the middle, left when flat and right when sharp. */
export default function TunerGauge({ cents }: TunerGaugeProps) {
  // A held name can run slightly past the end.
  const offset = Math.max(-WIDEST_CENTS, Math.min(WIDEST_CENTS, cents ?? 0));
  const share = (Math.abs(offset) / WIDEST_CENTS) * 50;

  // Hidden, because the state beside it says the same in words.
  return (
    <div className={styles.gauge} aria-hidden>
      <div className={styles.track}>
        {cents !== null && (
          <div
            className={styles.bar}
            style={{ left: `${offset < 0 ? 50 - share : 50}%`, width: `${share}%` }}
          />
        )}
        <div className={styles.middle} />
      </div>
      <div className={styles.ends}>
        <span>Flat</span>
        <span>Sharp</span>
      </div>
    </div>
  );
}
