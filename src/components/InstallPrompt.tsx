import { useEffect, useState } from "react";
import { useCurrentSession } from "../session-context";
import styles from "./InstallPrompt.module.css";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

function isIos(): boolean {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) && !("MSStream" in window)
  );
}

function isInStandaloneMode(): boolean {
  return (
    "standalone" in window.navigator &&
    (window.navigator as unknown as { standalone: boolean }).standalone
  );
}

/** Suggests installing the app, below whichever screen is showing, but never during a session. */
export default function InstallPrompt({ isHidden }: { isHidden: boolean }) {
  const { isStarting, isActive } = useCurrentSession();
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showIosPrompt, setShowIosPrompt] = useState(false);

  useEffect(() => {
    // Android/Chrome install prompt
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);

    // iOS: show manual instructions if not installed
    if (isIos() && !isInStandaloneMode()) {
      // Delay to avoid showing immediately on first visit
      const timer = setTimeout(() => setShowIosPrompt(true), 5000);
      return () => {
        window.removeEventListener("beforeinstallprompt", handler);
        clearTimeout(timer);
      };
    }

    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    setDeferredPrompt(null);
  };

  if (isHidden || isStarting || isActive) return null;

  if (deferredPrompt) {
    return (
      <div className={styles.suggestion}>
        <p>Install Web BPM for offline use</p>
        <div className={styles.buttons}>
          <button type="button" className="poster-button" onClick={() => setDeferredPrompt(null)}>
            Not now
          </button>
          <button type="button" className="poster-button poster-button-solid" onClick={handleInstall}>
            Install
          </button>
        </div>
      </div>
    );
  }

  if (showIosPrompt) {
    return (
      <div className={styles.suggestion}>
        <p>To install, tap Share, then Add to Home Screen</p>
        <button type="button" className="poster-button" onClick={() => setShowIosPrompt(false)}>
          OK
        </button>
      </div>
    );
  }

  return null;
}
