/**
 * How what one device sends goes into the running cooking. Shared by the
 * backend, the kitchen app and its browser tests.
 */

/**
 * What devices share of a cooking besides its id and its timers. Of each the
 * last one sent counts.
 */
export const LIVE_FIELDS = [
  "phase",
  "step",
  "recipeId",
  "sourceUrl",
  "language",
  "original",
  "recipe",
  "changes",
  "marked",
  "proposal",
  "notes",
  "draft",
] as const;
export type LiveField = (typeof LIVE_FIELDS)[number];

const MAX_TIMERS = 20;

/**
 * Timers merge one by one: `theirs`, except for the ids in `ids`, which are as
 * `mine` has them, also where that means gone. Next to finish first.
 */
export function mergeTimers<T extends { id: string; endsAt: number }>(
  theirs: T[],
  mine: T[],
  ids: readonly string[],
): T[] {
  const named = new Set(ids);
  return [
    ...theirs.filter((timer) => !named.has(timer.id)),
    ...mine.filter((timer) => named.has(timer.id)),
  ]
    .sort((a, b) => a.endsAt - b.endsAt)
    .slice(0, MAX_TIMERS);
}

export type LiveSave<S> = {
  session: S;
  /** The fields of it that this device changed. */
  changed: readonly LiveField[];
  /** The timers this device added, changed or stopped. */
  timerIds: readonly string[];
  /** Whether another cooking than the running one takes its place. */
  replace: boolean;
  /**
   * Replace only if this one is still running. For a cooking that has not begun:
   * what the device saw may be old by the time this arrives.
   */
  over?: string;
};

/**
 * The running cooking after a device saved. Timers belong to the stove, so they
 * stay when another cooking takes the place. Null if there is still none.
 */
export function nextCooking<
  S extends { id: string; timers: { id: string; endsAt: number }[] },
>(
  running: S | null,
  { session, changed, timerIds, replace, over }: LiveSave<S>,
): S | null {
  if (!running) return replace ? session : null;
  const timers = mergeTimers(running.timers, session.timers, timerIds);
  if (running.id !== session.id) {
    const takes = replace && (over === undefined || over === running.id);
    return { ...(takes ? session : running), timers };
  }
  return {
    ...running,
    // A field that was removed is missing, so it becomes undefined.
    ...Object.fromEntries(changed.map((key) => [key, session[key as keyof S]])),
    timers,
  };
}
