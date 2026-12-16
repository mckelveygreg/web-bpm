/**
 * Keeps the screen on until the function it returns is called. Browsers let go
 * whenever the app is hidden, so it asks again each time the app comes back.
 */
export function keepScreenOn(): () => void {
  if (!("wakeLock" in navigator)) return () => {};
  let isOver = false;
  let lock: WakeLockSentinel | null = null;

  const ask = async () => {
    try {
      const granted = await navigator.wakeLock.request("screen");
      // It may be over by now, or another request may have been granted first.
      if (isOver || (lock && !lock.released)) await granted.release();
      else lock = granted;
    } catch {
      // Not available or denied. The session carries on without it.
    }
  };
  const askIfVisible = () => {
    if (!document.hidden) void ask();
  };

  void ask();
  document.addEventListener("visibilitychange", askIfVisible);
  return () => {
    isOver = true;
    document.removeEventListener("visibilitychange", askIfVisible);
    void lock?.release();
  };
}
