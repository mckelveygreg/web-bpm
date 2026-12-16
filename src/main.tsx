import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import App from "./App";
import { markUpdateReady } from "./services/pwaUpdate";

registerSW({
  immediate: true,
  // Without this, it reloads at once, even during a session.
  onNeedReload: markUpdateReady,
  onRegisteredSW(_swUrl, registration) {
    void registration?.update();
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
