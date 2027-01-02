import {
  parseChange,
  parseRecipe,
  sameRecipe,
  type Change,
  type CookRecipe,
} from "@saucy-fork/backend/cooking";
import {
  inSampleLanguage,
  sampleFor,
  sampleRecipe,
} from "@saucy-fork/backend/sampleRecipe";
import type { LiveField } from "@saucy-fork/backend/liveMerge";
import {
  languageCode,
  viewerSpeech,
  type Speech,
} from "@saucy-fork/backend/speech";
import { useConvex, useConvexAuth } from "convex/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { storageKey, useAccount, type Role } from "../account";
import { newId } from "../id";
import {
  changedFields,
  changedTimers,
  follow,
  nextId,
  noteChanges,
} from "./live";

export type Timer = {
  id: string;
  label: string;
  endsAt: number;
  announced: boolean;
};

export type Session = {
  id: string;
  phase: "ingredients" | "cooking" | "closing" | "saved";
  step: number;
  /** Null for the sample recipe. */
  recipeId: string | null;
  /** The page that inspired the recipe, for a version saved in this browser. */
  sourceUrl?: string;
  /** The language of the recipe, where it is known. */
  language?: string;
  original: CookRecipe;
  /** The copy that is cooked. The original stays as it is. */
  recipe: CookRecipe;
  /** How many changes the cook accepted. */
  changes: number;
  /** The steps these changes were made for. */
  marked: number[];
  proposal: Change | null;
  timers: Timer[];
  notes: string[];
  draft: CookRecipe | null;
};

export const isChanged = ({ recipe, original }: Session) =>
  !sameRecipe(recipe, original);

/** Nothing that is stored at the end differs. */
export const sameResult = (a: Session, b: Session) =>
  a.recipe === b.recipe && a.notes === b.notes && a.draft === b.draft;

/**
 * Something would be lost if another recipe took its place. A saved cooking is
 * never underway, and timers do not count: they stay on the stove.
 */
export const isUnderway = ({
  phase,
  step,
  changes,
  notes,
}: Pick<Session, "phase" | "step" | "changes" | "notes">) =>
  phase === "cooking" ||
  phase === "closing" ||
  (phase === "ingredients" && (step > 0 || changes > 0 || notes.length > 0));

/** Running timers go on with the next recipe, they belong to the stove. */
export const startSession = (
  recipeId: string | null,
  original: CookRecipe,
  timers: Timer[] = [],
  sourceUrl?: string,
  // The sample is written in German, unless another language is given.
  language = recipeId === null ? "de" : undefined,
): Session => ({
  sourceUrl,
  language,
  id: newId(),
  phase: "ingredients",
  step: 0,
  recipeId,
  original,
  recipe: original,
  changes: 0,
  marked: [],
  proposal: null,
  timers,
  notes: [],
  draft: null,
});

const KEY = "cooking";
const MAX_AGE = 12 * 60 * 60_000;

type Stored = Session & { storedAt: number };

/** A phone may drop the page in the middle of cooking, so pick it up again. */
export function loadSession(role: Role): Session {
  const speech = viewerSpeech(role === "owner", navigator.language);
  return inSampleLanguage(readSession(role, speech), speech);
}

function readSession(role: Role, speech: Speech): Session {
  const sample = startSession(
    null,
    sampleFor(speech),
    [],
    undefined,
    languageCode(speech),
  );
  try {
    const stored = JSON.parse(
      localStorage.getItem(storageKey(KEY, role)) ?? "",
    ) as Stored;
    const recipe = parseRecipe(stored.recipe);
    const original = parseRecipe(stored.original ?? sampleRecipe);
    const recipeId = stored.recipeId ?? null;
    const usable =
      recipe &&
      original &&
      recipe.title === original.title &&
      recipe.steps.length === original.steps.length &&
      recipe.steps[stored.step] &&
      Array.isArray(stored.timers) &&
      Array.isArray(stored.notes) &&
      // A roast may take long without a tap, its timer still counts.
      Date.now() -
        Math.max(stored.storedAt, ...stored.timers.map((t) => t.endsAt)) <
        MAX_AGE;
    if (!usable) return sample;
    const { timers, sourceUrl } = stored;
    const { language } = stored;
    const fresh = startSession(recipeId, original, timers, sourceUrl, language);
    // Something may still be on the stove after the closing talk.
    if (stored.phase === "saved") return { ...fresh, id: nextId(stored.id) };
    const proposal = parseChange(stored.proposal, recipe);
    return {
      ...fresh,
      ...stored,
      recipeId,
      original,
      recipe,
      proposal: typeof proposal === "string" ? null : proposal,
    };
  } catch {
    return sample;
  }
}

/** Keeps it on this device only, for what came from another one. */
function keepSession(session: Session, role: Role) {
  try {
    const stored: Stored = { ...session, storedAt: Date.now() };
    localStorage.setItem(storageKey(KEY, role), JSON.stringify(stored));
  } catch {
    // Private mode or a full disk: cooking works, only resuming does not.
  }
}

/**
 * Keeps what was done on this device. `changed` and `timerIds` are what differs
 * from the last time, for the other devices.
 */
export function storeSession(
  session: Session,
  role: Role,
  changed: LiveField[] = [],
  timerIds: string[] = [],
) {
  // Only the owner's cooking is shared.
  if (role === "owner") noteChanges(session, changed, timerIds);
  keepSession(session, role);
}

const MAX_TIMERS = 20;

/** Adds a running timer, next to finish first. */
export const withTimer = (timers: Timer[], label: string, minutes: number) =>
  [
    ...timers,
    {
      id: newId(),
      label,
      endsAt: Date.now() + minutes * 60_000,
      announced: false,
    },
  ]
    .sort((a, b) => a.endsAt - b.endsAt)
    .slice(0, MAX_TIMERS);

/**
 * The microphone needs a tap, so talking about a recipe that is already on the
 * stove goes on from the ingredients page. The step stays.
 */
export const beforeTalking = (session: Session): Session =>
  session.phase === "cooking" ? { ...session, phase: "ingredients" } : session;

/** Cooked without cook mode: goes straight to the notes for next time. */
export const toClosing = (session: Session): Session => ({
  ...session,
  phase: "closing",
  step: session.recipe.steps.length - 1,
  proposal: null,
});

type Update = Partial<Session> | ((session: Session) => Partial<Session>);

/**
 * The cooking on this device. The owner's follows their other devices, see
 * live.ts; `anyRecipe` where no recipe is open in cook mode.
 */
export function useSession(initial: Session, anyRecipe = false) {
  const { role } = useAccount();
  const client = useConvex();
  const { isAuthenticated } = useConvexAuth();
  const [session, setSession] = useState(initial);
  // Voice callbacks outlive renders, so they read the latest state here.
  const latest = useRef(session);
  const live = useRef<ReturnType<typeof follow>>(null);

  useEffect(() => {
    if (role !== "owner" || !isAuthenticated) return;
    const following = follow(
      client,
      () => latest.current,
      (next) => {
        latest.current = next;
        setSession(next);
        keepSession(next, role);
      },
      anyRecipe,
    );
    live.current = following;
    return () => {
      live.current = null;
      following.stop();
    };
  }, [anyRecipe, client, isAuthenticated, role]);

  const update = useCallback(
    (change: Update) => {
      const before = latest.current;
      const patch = typeof change === "function" ? change(before) : change;
      latest.current = { ...before, ...patch };
      setSession(latest.current);
      storeSession(
        latest.current,
        role,
        changedFields(before, latest.current),
        changedTimers(before, latest.current),
      );
      live.current?.changed();
    },
    [role],
  );

  /** Starts the same recipe anew, the sample in the cook's language. */
  const reset = useCallback(
    () =>
      update(({ recipeId, original, timers, sourceUrl, language }) =>
        inSampleLanguage(
          startSession(recipeId, original, timers, sourceUrl, language),
          viewerSpeech(role === "owner", navigator.language),
        ),
      ),
    [role, update],
  );
  return { session, latest, update, reset };
}
