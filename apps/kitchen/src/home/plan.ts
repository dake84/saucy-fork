import { isTexts } from "@saucy-fork/backend/cooking";
import {
  ITEM_LENGTH,
  LINE_LENGTH,
  MAX_ITEMS,
  MAX_LINES,
  MAX_PORTIONS,
  parseSuggestion,
  parseTalk,
  SAID_LENGTH,
  type Diet,
  type DirectionsAnswer,
  type Household,
  type Meals,
  type Suggestion,
  type TalkLine,
} from "@saucy-fork/backend/planning";
import { useCallback, useRef, useState } from "react";
import { storageKey, useAccount } from "../account";
import { newId } from "../id";
import {
  amend,
  goTo,
  grow,
  mapTree,
  parseTree,
  pathOf,
  plant,
  valueOf,
  type Tree,
} from "./tree";

/** A version of a suggestion, and the wish it came from. */
export type Version = {
  wish: string;
  result: Suggestion;
  /** Set once this very version is saved. */
  recipeId: string | null;
};

/** A written recipe with everything the cook tried with it. Not saved yet. */
export type Draft = {
  id: string;
  /** The title of the direction it was written for. */
  direction: string;
  versions: Tree<Version>;
  /** What was said on the way here. Saved with the recipe, for the cook. */
  talk: TalkLine[];
  /** The id of the recipe this one adapts, to be saved as a variant. */
  of?: string;
  /** The language of the recipe it adapts, where that is known. */
  language?: string;
};

/** One written apart from a list: when, and for which diet. */
export type WrittenDraft = Draft & { createdAt: number; diet: Diet };

export type Found = Omit<DirectionsAnswer, "items" | "decided">;

/** The start page after one message. */
export type Spot = {
  /** What led here: words, or the name of a switch. */
  labels: Record<string, string>;
  items: string[];
  buy: string[];
  /** The cook's own words so far. */
  said: string;
  /** Null as long as the household decides. */
  diet: Diet | null;
  portions: number | null;
  meals: Meals;
  useUp: boolean;
  /** Null while nobody looked for a dish. */
  found: Found | null;
  /** Something has changed since then. */
  stale: boolean;
  drafts: Draft[];
};

type Plan = {
  startedAt: number;
  spots: Tree<Spot>;
  /** Made from an idea or a text, so they belong to no list. */
  written: WrittenDraft[];
};

export const labelOf = ({ labels }: Spot) =>
  Object.values(labels).join(", ") || "Your list";

export const dietOf = ({ diet }: Spot, household: Household | null): Diet =>
  diet ?? (household?.reading.vegetarian ? "vegetarian" : "meat");

export const portionsOf = ({ portions }: Spot, household: Household | null) =>
  portions ?? household?.reading.portions ?? 2;

/** Adaptations belong to their dish, not to a search, so every step has them. */
const adaptationsIn = ({ drafts }: Spot) => drafts.filter(({ of }) => of);

export const latestOf = (draft: Draft): Suggestion =>
  valueOf(draft.versions).result;

export const newestLines = (lines: TalkLine[]) =>
  lines
    .filter(({ text }) => text.trim() !== "")
    .map(({ role, text }) => ({ role, text: text.slice(0, LINE_LENGTH) }))
    .slice(-MAX_LINES);

const KEY = "planning";
const MAX_AGE = 12 * 60 * 60_000;
const MAX_DRAFTS = 9;

const emptySpot = (switches: Partial<Spot> = {}): Spot => ({
  labels: {},
  items: [],
  buy: [],
  said: "",
  diet: switches.diet ?? null,
  portions: switches.portions ?? null,
  meals: switches.meals ?? "one",
  useUp: switches.useUp ?? false,
  found: null,
  stale: false,
  drafts: [],
});

const emptyPlan = (switches?: Partial<Spot>): Plan => ({
  startedAt: Date.now(),
  spots: plant(emptySpot(switches)),
  written: [],
});

const recipeIdOf = (value: unknown) =>
  typeof value === "string" ? value : null;

function parseVersion(value: unknown): Version | null {
  const { wish, result, recipeId } = value as Version;
  const parsed = parseSuggestion(result);
  if (!parsed || typeof wish !== "string") return null;
  return { wish, result: parsed, recipeId: recipeIdOf(recipeId) };
}

function parseDraft(value: Draft): Draft | null {
  const { id, direction } = value;
  const versions = parseTree(value.versions, parseVersion);
  const talk = parseTalk(value.talk);
  if (typeof id !== "string" || typeof direction !== "string") return null;
  const of = typeof value.of === "string" ? value.of : undefined;
  const language =
    typeof value.language === "string" ? value.language : undefined;
  return versions && talk && { id, direction, versions, talk, of, language };
}

const isCount = (value: unknown) => typeof value === "number" && value > 0;

function parseFound(value: Found | null): Found | null {
  if (!value) return null;
  const matches = value.matches.filter(
    (match) =>
      typeof match.recipeId === "string" &&
      isTexts(match.have, 60, 100) &&
      isTexts(match.missing, 60, 100),
  );
  const directions = value.directions.filter(
    ({ title, note, minutes }) =>
      isTexts([title], 1, 200) && typeof note === "string" && isCount(minutes),
  );
  const leftovers = value.leftovers.filter(({ name, from }) =>
    isTexts([name, from], 2, 200),
  );
  if (!isTexts(value.season, 4, ITEM_LENGTH)) return null;
  if (!isTexts(value.wishes, 8, ITEM_LENGTH)) return null;
  const enoughFor = isCount(value.enoughFor) ? value.enoughFor : null;
  const { season, wishes } = value;
  return { matches, directions, leftovers, season, wishes, enoughFor };
}

const parseDrafts = (drafts: Draft[]) =>
  drafts.map(parseDraft).filter((draft) => draft !== null);

function parseWritten(value: WrittenDraft): WrittenDraft | null {
  const draft = parseDraft(value);
  const { createdAt, diet } = value;
  return draft && { ...draft, createdAt, diet };
}

function parseSpot(value: unknown): Spot | null {
  const spot = value as Spot;
  const { labels, items, buy, said, portions, diet } = spot;
  if (!isTexts(items, MAX_ITEMS, ITEM_LENGTH)) return null;
  if (!isTexts(buy, MAX_ITEMS, ITEM_LENGTH)) return null;
  if (typeof said !== "string" || said.length > SAID_LENGTH) return null;
  if (!isTexts(Object.values(labels), 100, SAID_LENGTH)) return null;
  return {
    labels,
    items,
    buy,
    said,
    diet: diet === "meat" || diet === "vegetarian" ? diet : null,
    portions: isCount(portions) && portions! <= MAX_PORTIONS ? portions : null,
    meals: spot.meals === "prep" ? "prep" : "one",
    useUp: spot.useUp === true,
    found: parseFound(spot.found),
    stale: spot.stale === true,
    drafts: parseDrafts(spot.drafts).slice(0, MAX_DRAFTS),
  };
}

const isFresh = (since: number) => Date.now() - since < MAX_AGE;

/** Makes room for a new one: what is saved goes first, then the oldest. */
function fitting(written: WrittenDraft[]): WrittenDraft[] {
  const saved = (draft: Draft) => valueOf(draft.versions).recipeId !== null;
  const leaving = [
    ...written.filter(saved),
    ...written.filter((draft) => !saved(draft)),
  ].slice(0, Math.max(0, written.length - MAX_DRAFTS));
  return written.filter((draft) => !leaving.includes(draft));
}

/**
 * Everything unsaved lives on this phone only, and only for the day. A list
 * counts from its start, a recipe written apart from it from its own.
 */
function loadPlan(key: string): Plan {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? "") as Plan;
    // A plan stored by an earlier app has none.
    const written = (stored.written ?? [])
      .map(parseWritten)
      .filter((draft) => draft !== null)
      .filter(({ createdAt }) => isFresh(createdAt));
    const spots = parseTree(stored.spots, parseSpot);
    if (spots && isFresh(stored.startedAt)) {
      return { startedAt: stored.startedAt, spots, written };
    }
    const next = { ...emptyPlan(), written };
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  } catch {
    return emptyPlan();
  }
}

export function usePlan() {
  const key = storageKey(KEY, useAccount().role);
  const [plan, setPlan] = useState(() => loadPlan(key));
  // Answers arrive long after a render, so they read the latest state here.
  const latest = useRef(plan);

  const write = useCallback(
    (next: Plan) => {
      latest.current = next;
      setPlan(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Private mode or a full disk: only a reload loses the plan.
      }
    },
    [key],
  );

  const now = useCallback(() => valueOf(latest.current.spots), []);

  /** Adds to the current state, which stays the same step of the way. */
  const add = useCallback(
    (change: (spot: Spot) => Partial<Spot>) => {
      const { spots } = latest.current;
      const spot = valueOf(spots);
      write({
        ...latest.current,
        spots: amend(spots, { ...spot, ...change(spot) }),
      });
    },
    [write],
  );

  /**
   * The next step. What was found stays a step to come back to; as long as
   * nobody has looked, several changes are one step.
   */
  const step = useCallback(
    (labels: Record<string, string>, change: Partial<Spot>) => {
      const { spots } = latest.current;
      const spot = valueOf(spots);
      const settled = spot.found !== null && !spot.stale;
      const next = { ...spot, ...change, stale: !change.found && !!spot.found };
      const kept = adaptationsIn(spot);
      write({
        ...latest.current,
        spots: settled
          ? grow(spots, { ...next, labels, drafts: kept })
          : amend(spots, {
              ...next,
              labels: { ...spot.labels, ...labels },
              drafts: change.found ? kept : spot.drafts,
            }),
      });
    },
    [write],
  );

  const back = useCallback(
    (id: string) => {
      const { spots } = latest.current;
      const kept = adaptationsIn(valueOf(spots));
      const there = goTo(spots, id);
      const spot = valueOf(there);
      // What an earlier step holds of them is out of date.
      const drafts = [...spot.drafts.filter(({ of }) => !of), ...kept];
      write({ ...latest.current, spots: amend(there, { ...spot, drafts }) });
    },
    [write],
  );

  /** The recipe was deleted, so its text here is unsaved again. */
  const forget = useCallback(
    (recipeId: string) => {
      const { spots, written } = latest.current;
      const unsave = <T extends Draft>(draft: T): T => ({
        ...draft,
        versions: mapTree(draft.versions, (version) =>
          version.recipeId === recipeId
            ? { ...version, recipeId: null }
            : version,
        ),
      });
      write({
        ...latest.current,
        written: written.map(unsave),
        spots: mapTree(spots, (spot) => ({
          ...spot,
          drafts: spot.drafts.filter(({ of }) => of !== recipeId).map(unsave),
        })),
      });
    },
    [write],
  );

  /** An adaptation of this recipe that is not saved yet. */
  const adaptationOf = useCallback(
    (recipeId: string) =>
      now().drafts.find(
        (draft) =>
          draft.of === recipeId && valueOf(draft.versions).recipeId === null,
      )?.id,
    [now],
  );

  /** Opens a saved recipe for changes. Returns the id of the new draft. */
  const adapt = useCallback(
    (of: string, result: Suggestion, language?: string) => {
      const id = newId();
      const versions = plant({ wish: "", result, recipeId: null });
      const draft = { id, of, direction: "", versions, talk: [], language };
      add(({ drafts }) => ({
        drafts: [...drafts, draft].slice(-MAX_DRAFTS),
      }));
      return id;
    },
    [add],
  );

  /** Forgets the list and what came of it, but not the switches. */
  const clear = useCallback(() => {
    const spot = now();
    const { written } = latest.current;
    const empty = emptyPlan(spot);
    const drafts = adaptationsIn(spot);
    const spots = amend(empty.spots, { ...valueOf(empty.spots), drafts });
    write({ ...empty, spots, written });
  }, [now, write]);

  const writtenNow = useCallback(() => latest.current.written, []);

  const setWritten = useCallback(
    (change: (written: WrittenDraft[]) => WrittenDraft[]) => {
      const written = fitting(change(latest.current.written));
      write({ ...latest.current, written });
    },
    [write],
  );

  const { spots, written } = plan;
  return {
    spots,
    spot: valueOf(spots),
    written,
    writtenNow,
    setWritten,
    now,
    add,
    step,
    back,
    clear,
    forget,
    adapt,
    adaptationOf,
  };
}

const inLines = (said: string): TalkLine[] =>
  Array.from({ length: Math.ceil(said.length / LINE_LENGTH) }, (_, index) => ({
    role: "user",
    text: said.slice(index * LINE_LENGTH, (index + 1) * LINE_LENGTH),
  }));

/** The talk so far, as it is kept with a recipe. */
export const talkBefore = (
  { said, items, buy }: Spot,
  direction: { title: string; note: string },
): TalkLine[] =>
  newestLines([
    ...inLines(said),
    {
      role: "user",
      text: items.length > 0 ? `There is: ${items.join(", ")}` : "",
    },
    { role: "user", text: buy.length > 0 ? `To buy: ${buy.join(", ")}` : "" },
    {
      role: "assistant",
      text: [direction.title, direction.note].filter(Boolean).join(": "),
    },
  ]);

export const versionsOf = (draft: Draft) => pathOf(draft.versions);
