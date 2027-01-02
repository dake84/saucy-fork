import { useCallback, useEffect, useMemo, useRef } from "react";
import { useAccount } from "../account";
import { Timers } from "../cook/Dock";
import {
  loadSession,
  useSession,
  withTimer,
  type Session,
} from "../cook/session";
import { useTimers } from "../cook/useTimers";
import { useWakeLock } from "../cook/useWakeLock";
import { Speaker } from "../voice/speaker";
import { useState } from "react";

/** What is on the stove while cook mode is not open: its timers go on. */
export function useStove() {
  const { role } = useAccount();
  const [initial] = useState<Session>(() => loadSession(role));
  const { session, latest, update } = useSession(initial, true);
  const { timers } = session;
  const active = timers.length > 0;
  const speaker = useRef<Speaker>(null);

  useEffect(() => {
    if (!active) return;
    // It only chimes, so the language never matters.
    const bell = new Speaker(
      () => {},
      () => {},
      () => "german",
    );
    speaker.current = bell;
    const unlock = () => bell.unlock();
    // Allowed at once after an earlier tap, else with the next one.
    unlock();
    window.addEventListener("click", unlock, true);
    return () => {
      window.removeEventListener("click", unlock, true);
      speaker.current = null;
      bell.close();
    };
  }, [active]);

  const chime = useCallback(() => speaker.current?.chime(), []);
  const now = useTimers(
    timers,
    latest,
    update,
    // The label is on screen, so here the bell alone is enough.
    useMemo(() => ({ chime, announce: () => {} }), [chime]),
  );
  useWakeLock(active);

  return {
    session,
    startTimer: (label: string, minutes: number) =>
      update({ timers: withTimer(latest.current.timers, label, minutes) }),
    timers: active && (
      <Timers
        timers={timers}
        now={now}
        compact
        onStop={(id) =>
          update({ timers: timers.filter((timer) => timer.id !== id) })
        }
      />
    ),
  };
}
