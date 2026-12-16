import { useCallback, useState } from "react";
import { ThemeProvider, CssBaseline, Snackbar, Alert } from "@mui/material";
import theme from "./theme";
import Layout, { type Tab } from "./components/Layout";
import LivePage, { type SessionNotice } from "./pages/LivePage";
import SessionsPage from "./pages/SessionsPage";
import SessionDetailPage from "./pages/SessionDetailPage";
import TunerPage from "./pages/TunerPage";
import InstallPrompt from "./components/InstallPrompt";
import SessionProvider from "./components/SessionProvider";
import { hardRefreshApp, refreshToLatestVersion } from "./services/pwaUpdate";

type RefreshNotice = {
  severity: "success" | "info";
  message: string;
} | null;

export default function App() {
  const [tab, setTab] = useState<Tab>("live");
  const [viewSessionId, setViewSessionId] = useState<string | null>(null);
  const [refreshNotice, setRefreshNotice] = useState<RefreshNotice>(null);
  const [sessionNotice, setSessionNotice] = useState<
    SessionNotice & { open: boolean }
  >({ open: false, message: "", severity: "success" });

  const handleSessionNotice = useCallback((notice: SessionNotice) => {
    setSessionNotice({ ...notice, open: true });
  }, []);

  // Keeps the text while the notice animates out.
  const closeSessionNotice = () => setSessionNotice((n) => ({ ...n, open: false }));

  const handleViewSession = useCallback((id: string) => {
    setViewSessionId(id);
  }, []);

  const handleBackToSessions = useCallback(() => {
    setViewSessionId(null);
  }, []);

  const handleTabChange = useCallback((newTab: Tab) => {
    setTab(newTab);
    setViewSessionId(null);
  }, []);

  const handleRefreshApp = useCallback(async () => {
    try {
      const usingServiceWorker = await refreshToLatestVersion();

      if (!usingServiceWorker) {
        setRefreshNotice({
          severity: "info",
          message: "Refreshing page…",
        });
        await hardRefreshApp();
        return;
      }

      setRefreshNotice({
        severity: "success",
        message: "Checking for update…",
      });
    } catch {
      setRefreshNotice({
        severity: "info",
        message: "Forcing hard refresh…",
      });
      await hardRefreshApp();
    }
  }, []);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <SessionProvider>
        <Layout
          tab={tab}
          onTabChange={handleTabChange}
          onRefreshApp={() => {
            void handleRefreshApp();
          }}
        >
          {tab === "live" && <LivePage onNotice={handleSessionNotice} />}
          {tab === "sessions" && !viewSessionId && (
            <SessionsPage onViewSession={handleViewSession} />
          )}
          {tab === "sessions" && viewSessionId && (
            <SessionDetailPage
              sessionId={viewSessionId}
              onBack={handleBackToSessions}
            />
          )}
          {tab === "tuner" && <TunerPage />}
        </Layout>
      </SessionProvider>
      <Snackbar
        open={refreshNotice !== null}
        autoHideDuration={2500}
        onClose={() => setRefreshNotice(null)}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert
          severity={refreshNotice?.severity ?? "info"}
          variant="filled"
          onClose={() => setRefreshNotice(null)}
        >
          {refreshNotice?.message ?? ""}
        </Alert>
      </Snackbar>
      <Snackbar
        open={sessionNotice.open}
        autoHideDuration={4000}
        onClose={closeSessionNotice}
      >
        <Alert
          severity={sessionNotice.severity}
          variant="filled"
          onClose={closeSessionNotice}
        >
          {sessionNotice.message}
        </Alert>
      </Snackbar>
      <InstallPrompt />
    </ThemeProvider>
  );
}
