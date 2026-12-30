import { useEffect } from "react";

/** Keeps the screen on. The browser drops the lock whenever the page hides. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let ended = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible") return;
      const next = await navigator.wakeLock.request("screen").catch(() => null);
      if (ended) void next?.release();
      else lock = next;
    };
    const reacquire = () => void acquire();
    reacquire();
    document.addEventListener("visibilitychange", reacquire);
    return () => {
      ended = true;
      document.removeEventListener("visibilitychange", reacquire);
      void lock?.release();
    };
  }, [active]);
}
