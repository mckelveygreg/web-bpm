import { useCallback, useState } from "react";
import TopBar, { type Screen } from "./components/TopBar";
import Notice, { type NoticeContent } from "./components/Notice";
import LivePage from "./pages/LivePage";
import SessionsPage from "./pages/SessionsPage";
import SessionDetailPage from "./pages/SessionDetailPage";
import SettingsPage from "./pages/SettingsPage";
import TunerPage from "./pages/TunerPage";
import InstallPrompt from "./components/InstallPrompt";
import SessionProvider from "./components/SessionProvider";
import UpdateLoader from "./components/UpdateLoader";
import "./poster.css";

export default function App() {
  const [screen, setScreen] = useState<Screen>("live");
  const [viewSessionId, setViewSessionId] = useState<string | null>(null);
  /** Something is under way on Live, besides a session. */
  const [isLiveBusy, setIsLiveBusy] = useState(false);
  const [notice, setNotice] = useState<NoticeContent | null>(null);

  const dismissNotice = useCallback(() => setNotice(null), []);

  const goTo = useCallback((next: Screen) => {
    setScreen(next);
    setViewSessionId(null);
  }, []);

  return (
    <SessionProvider>
      <div className="poster">
        <TopBar current={viewSessionId ? null : screen} onGo={goTo} />
        <main className="poster-screen">
          {screen === "live" && <LivePage onNotice={setNotice} onBusy={setIsLiveBusy} />}
          {screen === "sessions" && !viewSessionId && (
            <SessionsPage onViewSession={setViewSessionId} onOpenSettings={() => goTo("settings")} />
          )}
          {screen === "sessions" && viewSessionId && (
            <SessionDetailPage
              sessionId={viewSessionId}
              onNotice={setNotice}
              onDeleted={() => setViewSessionId(null)}
            />
          )}
          {screen === "tuner" && <TunerPage />}
          {screen === "settings" && <SettingsPage />}
        </main>
        <Notice notice={notice} onDismiss={dismissNotice} />
        {/* A small screen has no room for it beside a problem or a session's paper strip. */}
        <InstallPrompt isHidden={notice?.kind === "problem" || viewSessionId !== null} />
      </div>
      <UpdateLoader
        isBusy={notice !== null || viewSessionId !== null || screen === "tuner" || isLiveBusy}
      />
    </SessionProvider>
  );
}
