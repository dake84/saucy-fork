import { useEffect, useState, type RefObject } from "react";
import type { Session, Timer } from "./session";

const CHIME_EVERY_MS = 3000;

/** Ticks while timers exist; a finished one rings until it is dismissed. */
export function useTimers(
  timers: Timer[],
  latest: RefObject<Session>,
  update: (change: Partial<Session>) => void,
  ring: { chime: () => void; announce: (label: string) => void },
) {
  const [now, setNow] = useState(() => Date.now());
  const { chime, announce } = ring;
  const active = timers.length > 0;

  useEffect(() => {
    if (!active) return;
    let chimedAt = 0;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      const done = latest.current.timers.filter(
        (timer) => timer.endsAt <= time,
      );
      if (done.length === 0) return;
      if (time - chimedAt >= CHIME_EVERY_MS) {
        chimedAt = time;
        chime();
      }
      const silent = done.filter((timer) => !timer.announced);
      if (silent.length === 0) return;
      update({
        timers: latest.current.timers.map((timer) =>
          silent.includes(timer) ? { ...timer, announced: true } : timer,
        ),
      });
      silent.forEach((timer) => announce(timer.label));
    };
    tick();
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [active, latest, update, chime, announce]);

  return now;
}
