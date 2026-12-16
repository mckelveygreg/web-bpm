import { useSyncExternalStore } from "react";

/** A newer version is on the device, and shows once the page reloads. */
let isReady = false;
const listeners = new Set<() => void>();

function setReady(ready: boolean) {
  isReady = ready;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useIsUpdateReady(): boolean {
  return useSyncExternalStore(subscribe, () => isReady);
}

export function markUpdateReady() {
  setReady(true);
}

/** Reloads into the newer version. Anything the page is doing is lost. */
export function loadUpdate() {
  setReady(false);
  window.location.reload();
}

/**
 * Looks for a newer version and downloads it, without reloading. Resolves once
 * it is ready, or at once if there is none. Rejects when offline.
 */
export async function checkForUpdate(): Promise<void> {
  // Without a service worker, every visit already loads the latest version.
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration || isReady) return;

  await registration.update();
  const worker = registration.installing ?? registration.waiting;
  if (!worker) return;

  await new Promise<void>((resolve, reject) => {
    const settle = () => {
      if (worker.state === "activated") resolve();
      if (worker.state === "redundant") reject(new Error("The update didn't install"));
    };
    worker.addEventListener("statechange", settle);
    settle();
  });
  markUpdateReady();
}
