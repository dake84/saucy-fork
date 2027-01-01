/**
 * What a guest or a visitor saves: recipes, variants, notes and settings. It
 * stays in this browser and reaches neither the database nor the recipe site.
 */
import {
  isTexts,
  parseRecipe,
  type CookRecipe,
} from "@saucy-fork/backend/cooking";
import {
  ABOUT_LENGTH,
  nothingRead,
  parseLink,
  parseReading,
  type Reading,
} from "@saucy-fork/backend/planning";
import { useSyncExternalStore } from "react";
import type { Role } from "./account";
import { newId } from "./id";

export type Saved = {
  id: string;
  recipe: CookRecipe;
  minutes: number | null;
  /** The recipe this is a version of. */
  parentId: string | null;
  /** The page that inspired it. */
  sourceUrl?: string;
  /** The language it is written in, where that is known. */
  language?: string;
};
export type Settings = { about: string; reading: Reading };
export type Here = {
  recipes: Saved[];
  /** By recipe id, "sample" for the sample recipe. */
  notes: Record<string, string[]>;
  household: Settings | null;
};

const KEY = "saved-here";
const MAX_RECIPES = 100;
const nothing: Here = { recipes: [], notes: {}, household: null };

export const isHere = (recipeId: string) => recipeId.startsWith("local_");
export const noteKey = (recipeId: string | null) => recipeId ?? "sample";

function parseSaved(value: unknown): Saved | null {
  const { id, recipe, minutes, parentId, sourceUrl, language } = (value ??
    {}) as Saved;
  const parsed = parseRecipe(recipe);
  if (!parsed || typeof id !== "string" || !isHere(id)) return null;
  const source = parseLink(sourceUrl);
  return {
    ...(source && { sourceUrl: source }),
    ...(typeof language === "string" && { language }),
    id,
    recipe: parsed,
    minutes: typeof minutes === "number" ? minutes : null,
    parentId: typeof parentId === "string" ? parentId : null,
  };
}

function parse(text: string): Here {
  try {
    const stored = JSON.parse(text) as Partial<Here>;
    const { about, reading } = stored.household ?? {};
    return {
      recipes: (stored.recipes ?? [])
        .map(parseSaved)
        .filter((saved) => saved !== null),
      notes: Object.fromEntries(
        Object.entries(stored.notes ?? {}).filter(([, notes]) =>
          isTexts(notes, 20, 500),
        ),
      ),
      household:
        typeof about === "string" && about.length <= ABOUT_LENGTH
          ? { about, reading: parseReading(reading) ?? nothingRead }
          : null,
    };
  } catch {
    return nothing;
  }
}

let last = { text: "", here: nothing };

/** The same object as long as nothing changed. */
export function readHere(): Here {
  const text = localStorage.getItem(KEY) ?? "";
  if (text !== last.text) last = { text, here: text ? parse(text) : nothing };
  return last.here;
}

const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};

export const useHere = () => useSyncExternalStore(subscribe, readHere);

/**
 * The browser keeps nothing, for example in some private windows, or it is
 * full. The message says which.
 */
export class NotKept extends Error {}

function write(change: (here: Here) => Here) {
  try {
    localStorage.setItem(KEY, JSON.stringify(change(readHere())));
  } catch {
    throw new NotKept("This browser does not let the app keep anything.");
  }
  listeners.forEach((listener) => listener());
}

export const localId = (seed = newId()) => `local_${seed.replace(/\W/g, "")}`;

/**
 * Saving the same id again replaces the recipe. Nothing is dropped to make
 * room for another one. A version takes over the source of its recipe.
 */
export function keepRecipe(
  recipe: CookRecipe,
  minutes: number | null,
  parentId: string | null,
  id = localId(),
  sourceUrl = readHere().recipes.find((other) => other.id === parentId)
    ?.sourceUrl,
  language = readHere().recipes.find((other) => other.id === parentId)
    ?.language,
): string {
  const saved = {
    id,
    recipe,
    minutes,
    parentId,
    ...(sourceUrl && { sourceUrl }),
    ...(language && { language }),
  };
  const others = readHere().recipes.filter((other) => other.id !== id);
  if (others.length >= MAX_RECIPES) {
    throw new NotKept(
      `This browser keeps ${MAX_RECIPES} recipes. Delete one to save another.`,
    );
  }
  write((here) => ({ ...here, recipes: [saved, ...others] }));
  return id;
}

/** With its notes. */
export function removeRecipe(recipeId: string) {
  write((here) => {
    const { [recipeId]: _, ...notes } = here.notes;
    const recipes = here.recipes.filter(({ id }) => id !== recipeId);
    return { ...here, recipes, notes };
  });
}

/** The notes from the last cooking. An empty list removes them. */
export function keepNotes(recipeId: string | null, notes: string[]) {
  write((here) => {
    const { [noteKey(recipeId)]: _, ...others } = here.notes;
    return {
      ...here,
      notes: notes.length ? { ...others, [noteKey(recipeId)]: notes } : others,
    };
  });
}

/** Goes along with a guest's questions, as the server keeps nothing of it. */
export const householdExtra = (role: Role) => {
  const household = role === "guest" ? readHere().household : null;
  return household ? { household } : {};
};

export function keepHousehold(household: Settings | null) {
  write((here) => ({ ...here, household }));
}
