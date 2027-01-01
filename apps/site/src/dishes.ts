import { api } from "@saucy-fork/backend/api";
import type { FunctionReturnType } from "convex/server";
import { count, simplify, unbroken } from "./text";

export type Dish = FunctionReturnType<typeof api.site.cookbook>[number];
export type Recipe = NonNullable<FunctionReturnType<typeof api.site.recipe>>;
export type Version = Dish["topForks"][number];
export type Rating = Dish["rating"];

const grounds = ["yolk", "chilli", "ink", "white"] as const;
export type Ground = (typeof grounds)[number];

/** The color behind a photo. In the full cookbook, tiles in a row differ. */
export const groundAt = (index: number): Ground =>
  grounds[Math.max(0, index) % grounds.length];

/** The most forked dish leads, the others follow with the newest first. */
export function arrange(dishes: Dish[]): Dish[] {
  if (dishes.length === 0) return dishes;
  const lead = dishes.reduce((a, b) => (b.forkCount > a.forkCount ? b : a));
  return [lead, ...dishes.filter((dish) => dish !== lead)];
}

/**
 * The first dish and others with a full top 3 get a wide tile, the others only
 * while a narrow tile is left to sit beside each wide one.
 */
export function wideTiles(dishes: Dish[]): Set<Dish> {
  const wide = new Set(dishes.slice(0, 1));
  for (const dish of dishes.slice(1)) {
    const narrow = dishes.length - wide.size;
    if (dish.topForks.length === 3 && wide.size + 1 <= narrow - 1) {
      wide.add(dish);
    }
  }
  return wide;
}

/** Each word must appear somewhere: in a title, an ingredient or a tag. */
export function findDishes(dishes: Dish[], search: string, tag: string) {
  const wanted = simplify(search).split(/\s+/).filter(Boolean);
  return dishes.filter((dish) => {
    if (tag && !dish.tags.includes(tag)) return false;
    if (wanted.length === 0) return true;
    const words = simplify([...dish.words, ...dish.tags].join("\n"));
    return wanted.every((word) => words.includes(word));
  });
}

/** What each tag is shown as. An older backend sends no labels. */
export function tagLabels(
  dishes: Pick<Dish, "tags" | "tagLabels">[],
): Map<string, string> {
  const labels = new Map<string, string>();
  for (const dish of dishes) {
    dish.tags.forEach((tag, index) => {
      if (!labels.has(tag)) labels.set(tag, dish.tagLabels?.[index] ?? tag);
    });
  }
  return labels;
}

/** The most used tags first. */
export function topTags(dishes: Dish[], limit: number): string[] {
  const uses = new Map<string, number>();
  for (const { tags } of dishes) {
    for (const tag of tags) uses.set(tag, (uses.get(tag) ?? 0) + 1);
  }
  return [...uses]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([tag]) => tag);
}

/** What a version is called next to its dish: versions often share the title. */
export const versionLabel = (
  { title, renamed, changes }: Version,
  limit = 2,
): string => (renamed ? title : describe(changes, limit));

type IngredientChange = Version["changes"]["ingredients"][number];

function describeIngredient({ kind, name, amount, was }: IngredientChange) {
  if (kind === "added") return `with ${name}`;
  if (kind === "removed") return `without ${name}`;
  if (!amount) return `${name} without an amount`;
  const now = `${unbroken(amount)} ${name}`;
  return was ? `${now} instead of ${unbroken(was)}` : now;
}

/** For example "With Champignons, 1 EL Sojasoße instead of 2 EL". */
export function describe(changes: Version["changes"], limit: number): string {
  const { ingredients, steps } = changes;
  const changedSteps = unbroken(`${count(steps, "step")} changed`);
  if (ingredients.length === 0) {
    return `Same ingredients, ${steps ? changedSteps : "same steps"}`;
  }
  const parts = ingredients.slice(0, limit).map(describeIngredient);
  const hidden = ingredients.length - parts.length;
  if (hidden > 0) parts.push(unbroken(`${hidden} more`));
  else if (parts.length < limit && steps > 0) parts.push(changedSteps);
  const text = parts.join(", ");
  return text[0].toUpperCase() + text.slice(1);
}

/** What a version is known by first: the ingredients that are its own. */
export function leadingIngredients({
  ingredients,
  changes,
}: Pick<Recipe, "ingredients" | "changes">): string[] {
  const own = (changes?.ingredients ?? [])
    .filter(({ kind }) => kind !== "removed")
    .map(({ name }) => name);
  const names = [...own, ...ingredients.map(({ name }) => name)];
  return [...new Set(names)].slice(0, 5);
}
