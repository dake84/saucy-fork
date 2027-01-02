/**
 * Shares the owner's running cooking with their other devices. Each device
 * keeps cooking from its own storage, with or without a connection. What it
 * changed is sent when it can be, and only that; what another device changed
 * is taken over. Of the same field the last change counts. The microphone is
 * not part of it.
 */
import { api } from "@saucy-fork/backend/api";
import {
  LIVE_FIELDS,
  mergeTimers,
  type LiveField,
} from "@saucy-fork/backend/liveMerge";
import type { ConvexReactClient } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { isUnderway, type Session, type Timer } from "./session";

type Shared = FunctionArgs<typeof api.liveCooking.save>["session"];

/** What this device knows about the cooking it has in storage. */
type Sync = {
  id: string;
  /** The server has had it. */
  shared: boolean;
  /** The id of the shared cooking this one took the place of on this device. */
  replaces?: string;
  /** What the server had when it was last taken over. */
  base: Partial<Shared>;
  /** Changed here and not sent yet, each with the number of its last change. */
  unsent: Partial<Record<LiveField, number>>;
  /** The same for timers, by their id. They belong to the stove, not to `id`. */
  timers: Record<string, number>;
  /** This device has had the server's timers. */
  synced: boolean;
};

const KEY = "cooking-sync";
/** What the browser did not keep, for as long as the page is open. */
let unkept: Sync | null = null;

function readSync(): Sync | null {
  if (unkept) return unkept;
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as Sync | null;
  } catch {
    return null;
  }
}

function writeSync(sync: Sync) {
  try {
    localStorage.setItem(KEY, JSON.stringify(sync));
    unkept = null;
  } catch {
    // Private mode or a full disk.
    unkept = sync;
  }
}

/** Without what each device keeps for itself: it says when a timer is done. */
const sharedTimers = (timers: Timer[]) =>
  timers.map(({ id, label, endsAt }) => ({ id, label, endsAt }));

/** The fields both sides compare. */
function toShared(session: Session): Shared {
  const shared = Object.fromEntries(
    LIVE_FIELDS.flatMap((field) =>
      session[field] === undefined ? [] : [[field, session[field]]],
    ),
  ) as Omit<Shared, "id" | "timers">;
  return { ...shared, id: session.id, timers: sharedTimers(session.timers) };
}

/** The server returns the keys of an object in another order. */
const text = (value: unknown) =>
  JSON.stringify(value, (_, part: unknown) =>
    part && typeof part === "object" && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).sort())
      : part,
  );
const same = (a: unknown, b: unknown) => text(a) === text(b);

/** The fields of a change that the other devices would notice. */
export function changedFields(before: Session, after: Session): LiveField[] {
  const [a, b] = [toShared(before), toShared(after)];
  return LIVE_FIELDS.filter((field) => !same(a[field], b[field]));
}

/** The timers that a change added, changed or stopped. */
export function changedTimers(before: Session, after: Session): string[] {
  const [a, b] = [before, after].map(
    ({ timers }) =>
      new Map(sharedTimers(timers).map((timer) => [timer.id, text(timer)])),
  );
  return [...new Set([...a.keys(), ...b.keys()])].filter(
    (id) => a.get(id) !== b.get(id),
  );
}

let count = Date.now();
const numbered = (keys: readonly string[]) =>
  Object.fromEntries(keys.map((key) => [key, ++count]));

/** Notes what is to be sent. Another cooking than before is sent as a whole. */
export function noteChanges(
  session: Session,
  changed: readonly LiveField[],
  timerIds: readonly string[],
) {
  const last = readSync();
  const known = last?.id === session.id ? last : null;
  if (known && changed.length === 0 && timerIds.length === 0) return;
  writeSync({
    id: session.id,
    shared: known?.shared ?? false,
    replaces: known ? known.replaces : last?.shared ? last.id : last?.replaces,
    base: known?.base ?? {},
    unsent: {
      ...known?.unsent,
      ...numbered(known ? changed : LIVE_FIELDS),
    },
    timers: {
      ...last?.timers,
      // Before the first look at the server, all of them are news to it.
      ...numbered(last?.synced ? [] : session.timers.map(({ id }) => id)),
      ...numbered(timerIds),
    },
    synced: last?.synced ?? false,
  });
}

/**
 * The id of what follows a saved cooking on the stove. Every device comes to
 * the same one, so that they stay together.
 */
export const nextId = (id: string) => {
  // `newId` is hex, so the dash is free. The routes take it in a session id.
  const [first, count] = id.split("-");
  return `${first}-${Number(count ?? 0) + 1}`;
};

const hasUnsent = (sync: Sync | null) =>
  sync !== null && Object.keys(sync.unsent).length > 0;

/**
 * Whether the cooking of this device takes the place of the one the server has,
 * `remote` being its id. Just looking at a recipe must not, and timers alone
 * need not, as they merge by themselves.
 */
const takesPlace = (
  session: Session,
  sync: Sync | null,
  remote: string | null,
) =>
  sync?.id === session.id &&
  hasUnsent(sync) &&
  (isUnderway(session) ||
    (remote === null
      ? session.timers.length > 0
      : remote === session.id || remote === sync.replaces));

/** With the server's timers, except for what was changed here and not sent. */
function withTimers(
  session: Session,
  remote: Shared["timers"],
  unsent: Sync["timers"],
): Session {
  const mine = sharedTimers(session.timers);
  const merged = mergeTimers(remote, mine, Object.keys(unsent));
  if (same(merged, mine)) return session;
  const announced = new Set(
    session.timers.flatMap((timer) => (timer.announced ? [timer.id] : [])),
  );
  return {
    ...session,
    timers: merged.map((timer) => ({
      ...timer,
      announced: announced.has(timer.id),
    })),
  };
}

/**
 * What this device cooks, now that the server has `remote`. The same object if
 * that changes nothing. Its timers are taken over in any case. `anyRecipe` is
 * for outside cook mode: cook mode takes another cooking only for the recipe
 * it has open.
 */
export function receive(
  session: Session,
  remote: Shared,
  anyRecipe: boolean,
): Session {
  const sync = readSync() ?? {
    id: session.id,
    shared: false,
    base: {},
    unsent: {},
    timers: numbered(session.timers.map(({ id }) => id)),
    synced: false,
  };
  let next = withTimers(session, remote.timers, sync.timers);
  const known = sync.id === session.id ? sync : null;

  if (remote.id !== session.id) {
    const underway = isUnderway(session);
    // The server had all of it, so nothing of it is lost.
    const clean = known !== null && known.shared && !hasUnsent(known);
    // A saved dish stays on screen until the recipe is cooked again.
    const fits =
      anyRecipe ||
      (remote.recipeId === session.recipeId &&
        (session.phase === "saved" ? isUnderway(remote) : !underway || clean));
    // What was never shared is only replaced if nothing would be lost.
    const free =
      !takesPlace(session, known, remote.id) && (known?.shared || !underway);
    if (remote.phase === "saved" || !fits || !free) {
      writeSync({ ...sync, synced: true });
      return next;
    }
    writeSync({
      ...sync,
      id: remote.id,
      shared: true,
      replaces: undefined,
      base: remote,
      unsent: {},
      synced: true,
    });
    return LIVE_FIELDS.reduce(
      (taken, field) => ({ ...taken, [field]: remote[field] }),
      { ...next, id: remote.id },
    );
  }

  const unsent = known?.unsent ?? {};
  const base: Partial<Shared> = { ...known?.base };
  for (const field of LIVE_FIELDS) {
    if (field in unsent || same(remote[field], base[field])) continue;
    if (!same(remote[field], next[field])) {
      next = { ...next, [field]: remote[field] };
    }
    Object.assign(base, { [field]: remote[field] });
  }
  writeSync({
    ...sync,
    id: session.id,
    shared: true,
    replaces: known?.replaces,
    base,
    unsent,
    synced: true,
  });
  return next;
}

let sending = false;
/** Looks at both sides again, set by whoever shows the cooking now. */
let wake = () => {};

/**
 * One request at a time: without a connection it waits in the client, and what
 * changes meanwhile goes with the next one.
 */
function send(
  client: ConvexReactClient,
  session: Session,
  remote: string | null,
) {
  const sync = readSync();
  if (sending || !sync) return;
  const replace = takesPlace(session, sync, remote);
  const timerIds = Object.keys(sync.timers);
  // Without a running cooking there is nothing for timers to merge into.
  if (!replace && (remote === null || timerIds.length === 0)) return;
  const fields = replace ? sync.unsent : {};
  const timers = sync.timers;
  sending = true;
  client
    .mutation(api.liveCooking.save, {
      session: toShared(session),
      changed: Object.keys(fields) as LiveField[],
      timerIds,
      replace,
      ...(!isUnderway(session) && { over: sync.replaces ?? session.id }),
    })
    .then(
      () => {
        sending = false;
        const now = readSync();
        if (now) {
          /** Without what was sent and has not changed since. */
          const left = (
            all: Partial<Record<string, number>>,
            sent: Partial<Record<string, number>>,
          ) =>
            Object.fromEntries(
              Object.entries(all).filter(([key, n]) => sent[key] !== n),
            ) as Record<string, number>;
          const mine = now.id === session.id;
          writeSync({
            ...now,
            shared: now.shared || (mine && replace),
            unsent: mine ? left(now.unsent, fields) : now.unsent,
            timers: left(now.timers, timers),
          });
        }
        wake();
      },
      // Refused, or a backend without it. The next change tries again.
      () => {
        sending = false;
      },
    );
}

/**
 * Follows the running cooking. `apply` gets what this device cooks from now
 * on; `changed` is to be called after a change here.
 */
export function follow(
  client: ConvexReactClient,
  read: () => Session,
  apply: (session: Session) => void,
  anyRecipe: boolean,
) {
  const watch = client.watchQuery(api.liveCooking.current, {});
  const look = () => {
    let running;
    try {
      running = watch.localQueryResult();
    } catch {
      // A backend without it: the cooking stays on this device.
      return;
    }
    // Nothing is known yet, so nothing is sent either.
    if (running === undefined) return;
    if (running) {
      const next = receive(read(), running.session, anyRecipe);
      if (next !== read()) apply(next);
    }
    send(client, read(), running?.session.id ?? null);
  };
  const stop = watch.onUpdate(look);
  wake = look;
  look();
  return {
    changed: look,
    stop: () => {
      stop();
      if (wake === look) wake = () => {};
    },
  };
}
