import { api } from "@saucy-fork/backend/api";
import type { FunctionReturnType } from "convex/server";
import type { Messages } from "./messages";
import { simplify, unbroken } from "./text";

export type Dish = FunctionReturnType<typeof api.site.cookbook>[number];
export type Recipe = NonNullable<FunctionReturnType<typeof api.site.recipe>>;
export type Version = Dish["topForks"][number];
export type Rating = Dish["rating"];

const grounds = ["yolk", "chilli", "ink", "white"] as const;
export type Ground = (typeof grounds)[number];

/** The color behind a text poster. In the full cookbook, tiles in a row differ. */
export const groundAt = (index: number): Ground =>
  grounds[Math.max(0, index) % grounds.length];

const photoGrounds = ["yolk", "chilli", "white"] as const;
export type PhotoGround = (typeof photoGrounds)[number];

/** The sunlit studio color behind a dish photo: alternates without black. */
export const photoGroundAt = (index: number): PhotoGround =>
  photoGrounds[Math.max(0, index) % photoGrounds.length];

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

/** A label that is the tag itself is English, as tags are. */
export const tagLanguage = (tag: string, label: string, language: string) =>
  label === tag ? "en" : language;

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

/** A piece of a sentence. A `name` is written in the language of the recipe. */
export type Part = { text: string; name?: boolean };

type IngredientChange = Version["changes"]["ingredients"][number];

function describeIngredient(
  t: Messages,
  { kind, name, amount, was }: IngredientChange,
): Part[] {
  const [before, said, after] =
    kind === "added"
      ? t.added(name)
      : kind === "removed"
        ? t.removed(name)
        : !amount
          ? t.noAmount(name)
          : t.changed(unbroken(amount), name, was ? unbroken(was) : "");
  return [{ text: before }, { text: said, name: true }, { text: after }];
}

/** Keeps a number with the word after it. Longer phrases may still break. */
const counted = (text: string) => text.replace(" ", "\u00a0");

/** For example "With Champignons, 1 EL Sojasoße instead of 2 EL". */
export function describe(
  t: Messages,
  changes: Version["changes"],
  limit: number,
): Part[] {
  const { ingredients, steps } = changes;
  const changedSteps = { text: counted(t.stepsChanged(steps)) };
  if (ingredients.length === 0) {
    return [
      { text: `${t.sameIngredients}, ` },
      steps ? changedSteps : { text: t.sameSteps },
    ];
  }
  const listed = ingredients
    .slice(0, limit)
    .map((change) => describeIngredient(t, change));
  const hidden = ingredients.length - listed.length;
  if (hidden > 0) listed.push([{ text: counted(t.more(hidden)) }]);
  else if (listed.length < limit && steps > 0) listed.push([changedSteps]);
  const parts = listed
    .flatMap((part, index) => (index ? [{ text: ", " }, ...part] : part))
    .filter(({ text }) => text);
  const [first] = parts;
  parts[0] = {
    ...first,
    text: first.text[0].toUpperCase() + first.text.slice(1),
  };
  return parts;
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
