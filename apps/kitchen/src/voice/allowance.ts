import { useEffect, useState, useSyncExternalStore } from "react";

// What a guest has left of today's listening, as the server last said.

type Allowance = {
  /** Seconds not yet granted, null while nobody said. */
  left: number | null;
  /** When the session that is running ends. */
  sessionEndsAt: number;
  /** How long that session may last, in seconds. */
  session: number;
};

let allowance: Allowance = { left: null, sessionEndsAt: 0, session: 0 };
const listeners = new Set<() => void>();

function set(next: Partial<Allowance>) {
  allowance = { ...allowance, ...next };
  listeners.forEach((listener) => listener());
}

export const setVoiceLeft = (left: number) => set({ left });

/** A session of so many seconds began, with `left` for later ones. */
export const voiceGranted = (seconds: number, left: number) =>
  set({ left, session: seconds, sessionEndsAt: Date.now() + seconds * 1000 });

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** "2:30 of voice left today". Counts down while a session runs. */
export function useVoiceLeft(listening: boolean): string | null {
  const { left, sessionEndsAt, session } = useSyncExternalStore(
    subscribe,
    () => allowance,
  );
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!listening) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [listening]);
  if (left === null) return null;
  // What the microphone did not use of its session is gone.
  const running = listening ? Math.max(0, sessionEndsAt - now) / 1000 : 0;
  const seconds = Math.ceil(left + Math.min(running, session));
  const rest = String(seconds % 60).padStart(2, "0");
  return `${Math.floor(seconds / 60)}:${rest} of voice left today`;
}
