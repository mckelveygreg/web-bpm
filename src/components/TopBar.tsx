import { formatClock } from "../format-clock";
import { useCurrentSession } from "../session-context";
import styles from "./TopBar.module.css";

export type Screen = "live" | "sessions" | "tuner" | "settings";

interface TopBarProps {
  /** The screen showing, which needs no way to itself. Null inside a saved session. */
  current: Screen | null;
  onGo: (screen: Screen) => void;
}

/** The words at the top of every screen, including the way back to Live. */
export default function TopBar({ current, onGo }: TopBarProps) {
  const { isActive, isRecordingAudio, elapsed } = useCurrentSession();

  const link = (screen: Screen, words: string, isSolid = false) =>
    current !== screen && (
      <button
        type="button"
        className={`poster-button ${isSolid ? "poster-button-solid" : ""}`}
        onClick={() => onGo(screen)}
      >
        {words}
      </button>
    );

  return (
    <nav className={styles.bar} aria-label="Screens">
      {link("live", isActive ? "Live · running" : "Live", isActive)}
      {link("sessions", "Sessions")}
      {link("tuner", "Tuner")}
      {current === "live" && isActive && <span className={styles.clock}>{formatClock(elapsed)}</span>}
      {/* Live says so itself, beside the tempo or the target. */}
      {current !== "live" && isRecordingAudio && <span className={styles.recording}>Recording</span>}
    </nav>
  );
}
