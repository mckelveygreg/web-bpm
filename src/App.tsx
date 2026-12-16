import { useCallback, useState } from "react";
import { ThemeProvider, CssBaseline } from "@mui/material";
import theme from "./theme";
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
  const [notice, setNotice] = useState<NoticeContent | null>(null);

  const dismissNotice = useCallback(() => setNotice(null), []);

  const goTo = useCallback((next: Screen) => {
    setScreen(next);
    setViewSessionId(null);
  }, []);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <SessionProvider>
        <div className="poster">
          <TopBar current={viewSessionId ? null : screen} onGo={goTo} />
          <main className="poster-screen">
            {screen === "live" && <LivePage onNotice={setNotice} />}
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
        </div>
        <InstallPrompt />
        <UpdateLoader isBusy={notice !== null || viewSessionId !== null} />
      </SessionProvider>
    </ThemeProvider>
  );
}
