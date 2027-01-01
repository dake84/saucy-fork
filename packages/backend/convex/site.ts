/** Everything the public recipe site reads about recipes. */
import { v, type Infer } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { findCookName, findHousehold } from "./household";
import { changesValidator, describeChanges } from "./lineage";
import { publicUrl } from "./photoStore";
import { OWNER } from "./recipes";
import { recipeFields } from "./schema";
import { primaryLanguage } from "./translation";

/** The newest versions the cookbook looks at. */
const MAX_RECIPES = 500;
const MAX_VERSIONS = 100;
const TOP_FORKS = 3;

const imageValidator = v.object({
  /** The widest of `sources`, for a browser that picks none. */
  url: v.string(),
  /** WebP, narrowest first, no metadata but an AI note. Never the raw photo. */
  sources: v.array(v.object({ url: v.string(), width: v.number() })),
  /** Generated. The page lays "AI image" over it; files only say so in XMP. */
  isAi: v.boolean(),
});

const ratingValidator = v.object({ average: v.number(), count: v.number() });

const versionValidator = v.object({
  _id: v.id("recipes"),
  title: v.string(),
  /** Has a title of its own, not only another language than the dish. */
  renamed: v.boolean(),
  rating: v.union(ratingValidator, v.null()),
  /** Compared with the dish the version is listed under. */
  changes: changesValidator,
});

type Version = Infer<typeof versionValidator>;

/** Loads a recipe by an id from outside, only if it is published. */
export async function getPublished(
  ctx: QueryCtx,
  recipeId: string,
): Promise<Doc<"recipes"> | null> {
  const id = ctx.db.normalizeId("recipes", recipeId);
  const recipe = id && (await ctx.db.get("recipes", id));
  return recipe?.visibility === "public" ? recipe : null;
}

export const ratingOf = ({ ratings }: Doc<"recipes">) =>
  ratings && ratings.count > 0
    ? { average: ratings.sum / ratings.count, count: ratings.count }
    : null;

/** The longest language code that BCP 47 asks software to accept. */
const MAX_LANG_LENGTH = 35;

const normalizeLang = (lang: string) => lang.trim().toLowerCase();

/**
 * Nothing reads `languages` any more. A site loaded before that still walks
 * the list and breaks without it, so it stays, empty, until none is left.
 */
const NO_LANGUAGES: string[] = [];

/**
 * The text in the requested language, else in English, else as it was written.
 * `resolveLanguage` on the site picks in the same order.
 */
function localize(recipe: Doc<"recipes">, lang?: string) {
  const base = recipe.language ? normalizeLang(recipe.language) : undefined;
  if (lang && lang.length <= MAX_LANG_LENGTH) {
    const wanted = normalizeLang(lang);
    const translations = Object.entries(recipe.translations ?? {});
    for (const language of [wanted, wanted.split("-")[0], "en"]) {
      if (language === base) break;
      const found = translations.find(
        ([code]) => normalizeLang(code) === language,
      );
      if (found) {
        const { title, ingredients, steps } = found[1];
        return { title, ingredients, steps, language };
      }
    }
  }
  return {
    title: recipe.title,
    ingredients: recipe.ingredients.map(({ name, amount }) => ({
      name,
      amount,
    })),
    steps: recipe.steps,
    language: base,
  };
}

/** Compares two versions in one language, never one text with a translation. */
function changesBetween(
  head: Doc<"recipes">,
  version: Doc<"recipes">,
  lang?: string,
) {
  const [from, to] = [localize(head, lang), localize(version, lang)];
  return from.language === to.language
    ? describeChanges(from, to)
    : describeChanges(localize(head), localize(version));
}

export const findTagName = (ctx: QueryCtx, tag: string) =>
  ctx.db
    .query("tagNames")
    .withIndex("by_tag", (q) => q.eq("tag", tag))
    .first();

/** What the tags are called in German, where that is known. */
async function germanTags(ctx: QueryCtx, tags: Iterable<string>) {
  const names = new Map<string, string>();
  for (const tag of new Set(tags)) {
    const found = await findTagName(ctx, tag);
    if (found) names.set(tag, found.de);
  }
  return names;
}

/** What the tags are shown as, in their order. The tags themselves are English. */
const labelsOf = (
  tags: string[],
  german: Map<string, string>,
  lang?: string,
) =>
  lang && primaryLanguage(lang) === "de"
    ? tags.map((tag) => german.get(tag) ?? tag)
    : tags;

/** All titles and ingredient names across base text and translations. */
function searchableWords(recipe: Doc<"recipes">): string[] {
  const words = [recipe.title, ...recipe.ingredients.map(({ name }) => name)];
  for (const tr of Object.values(recipe.translations ?? {})) {
    words.push(tr.title, ...tr.ingredients.map(({ name }) => name));
  }
  return words;
}

/**
 * Only the variants: the raw photo and the cook's own one are private. A photo
 * without variants is not shown until `dishImages.backfill` has made them.
 */
async function imageOf(ctx: QueryCtx, recipe: Doc<"recipes">) {
  const sources: { url: string; width: number }[] = [];
  for (const { id, width } of recipe.imageVariants ?? []) {
    const url = await ctx.storage.getUrl(id);
    if (url) sources.push({ url, width });
  }
  for (const { key, width } of recipe.r2Image?.variants ?? []) {
    const url = publicUrl(key);
    if (url) sources.push({ url, width });
  }
  const widest = sources.at(-1);
  return widest
    ? { url: widest.url, sources, isAi: recipe.imageIsAi ?? false }
    : null;
}

/** A variant without a photo of its own shows the one of its original. */
const shownImageOf = async (
  ctx: QueryCtx,
  recipe: Doc<"recipes">,
  original: Doc<"recipes"> | null,
) =>
  (await imageOf(ctx, recipe)) ??
  (original && original._id !== recipe._id
    ? await imageOf(ctx, original)
    : null);

/**
 * The version that stands for the dish. The original, unless it is private:
 * then the first published version. Nothing of a private original is returned,
 * so versions are compared with the head, never with an unpublished recipe.
 */
const headOf = (family: Doc<"recipes">[]) =>
  family.find(({ parentId }) => !parentId) ??
  family.reduce((a, b) => (b._creationTime < a._creationTime ? b : a));

/** Best rated first, then the most rated, then the newest. */
function versionsOf(
  head: Doc<"recipes">,
  family: Doc<"recipes">[],
  lang?: string,
): Version[] {
  return family
    .filter(({ _id }) => _id !== head._id)
    .map((recipe) => ({ recipe, rating: ratingOf(recipe) }))
    .sort(
      (a, b) =>
        (b.rating?.average ?? 0) - (a.rating?.average ?? 0) ||
        (b.rating?.count ?? 0) - (a.rating?.count ?? 0) ||
        b.recipe._creationTime - a.recipe._creationTime,
    )
    .map(({ recipe, rating }) => {
      const localized = localize(recipe, lang);
      return {
        _id: recipe._id,
        title: localized.title,
        renamed: recipe.title !== head.title,
        rating,
        changes: changesBetween(head, recipe, lang),
      };
    });
}

/** All published dishes, each with its best forks. */
export const cookbook = query({
  args: { lang: v.optional(v.string()) },
  returns: v.array(
    v.object({
      _id: v.id("recipes"),
      title: v.string(),
      servings: v.number(),
      steps: v.number(),
      tags: v.array(v.string()),
      /** The tags in the requested language, for display only. */
      tagLabels: v.optional(v.array(v.string())),
      language: v.optional(v.string()),
      languages: v.array(v.string()),
      image: v.union(imageValidator, v.null()),
      rating: v.union(ratingValidator, v.null()),
      forkCount: v.number(),
      topForks: v.array(versionValidator),
      /** Printed in place of a photo. */
      firstIngredients: v.array(v.string()),
      /** Titles and ingredients of all versions, for the search. */
      words: v.array(v.string()),
    }),
  ),
  handler: async (ctx, { lang }) => {
    const recipes = await ctx.db
      .query("recipes")
      .withIndex("by_visibility", (q) => q.eq("visibility", "public"))
      .order("desc")
      .take(MAX_RECIPES);

    // Newest first, so a dish moves up when a version of it is published.
    const families = new Map<Id<"recipes">, Doc<"recipes">[]>();
    for (const recipe of recipes) {
      const key = recipe.parentId ?? recipe._id;
      const family = families.get(key);
      if (family) family.push(recipe);
      else families.set(key, [recipe]);
    }
    // An old original may lie beyond the newest versions.
    if (recipes.length === MAX_RECIPES) {
      for (const [id, family] of families) {
        if (family.some(({ _id }) => _id === id)) continue;
        const original = await getPublished(ctx, id);
        if (original) family.push(original);
      }
    }

    const german = await germanTags(
      ctx,
      recipes.flatMap(({ tags }) => tags),
    );
    return await Promise.all(
      [...families.values()].map(async (family) => {
        const head = headOf(family);
        const localized = localize(head, lang);
        const versions = versionsOf(head, family, lang);
        return {
          _id: head._id,
          title: localized.title,
          servings: head.servings,
          steps: localized.steps.length,
          tags: head.tags,
          tagLabels: labelsOf(head.tags, german, lang),
          ...(localized.language !== undefined
            ? { language: localized.language }
            : {}),
          languages: NO_LANGUAGES,
          image: await imageOf(ctx, head),
          rating: ratingOf(head),
          forkCount: versions.length,
          topForks: versions.slice(0, TOP_FORKS),
          firstIngredients: localized.ingredients
            .slice(0, 5)
            .map((i) => i.name),
          words: [
            ...new Set([
              ...family.flatMap(searchableWords),
              ...head.tags.flatMap((tag) => german.get(tag) ?? []),
            ]),
          ],
        };
      }),
    );
  },
});

/** The cook's display name, only while they allow it for all their dishes. */
async function cookName(ctx: QueryCtx): Promise<string | null> {
  const household = await findHousehold(ctx);
  return household?.showName ? await findCookName(ctx) : null;
}

/** Only a dish the app wrote, with its estimated time, may be untried. */
const wasCooked = async (ctx: QueryCtx, { _id, minutes }: Doc<"recipes">) =>
  minutes === undefined ||
  (await ctx.db
    .query("cookings")
    .withIndex("by_recipe", (q) => q.eq("recipeId", _id))
    .first()) !== null;

/** One published recipe with its lineage, or null. */
export const recipe = query({
  // A string, because the id comes from a link that may be mistyped.
  args: { recipeId: v.string(), lang: v.optional(v.string()) },
  returns: v.union(
    v.object({
      _id: v.id("recipes"),
      ...recipeFields,
      tags: v.array(v.string()),
      /** The tags in the requested language, for display only. */
      tagLabels: v.optional(v.array(v.string())),
      language: v.optional(v.string()),
      languages: v.array(v.string()),
      /** The page that inspired the recipe. */
      sourceUrl: v.optional(v.string()),
      image: v.union(imageValidator, v.null()),
      rating: v.union(ratingValidator, v.null()),
      /** Who cooks it, if the cook wants to be named. */
      cook: v.union(v.string(), v.null()),
      /** False for a dish the app wrote that nobody cooked as written yet. */
      cooked: v.boolean(),
      /** The dish this is a version of. Null if it stands for the dish. */
      head: v.union(
        v.object({
          _id: v.id("recipes"),
          title: v.string(),
          /** False if the original itself is not published. */
          isOriginal: v.boolean(),
        }),
        v.null(),
      ),
      /** What differs from the head. */
      changes: v.union(versionValidator.fields.changes, v.null()),
      /** All other published versions of the dish, without the head. */
      versions: v.array(versionValidator),
    }),
    v.null(),
  ),
  handler: async (ctx, { recipeId, lang }) => {
    const found = await getPublished(ctx, recipeId);
    if (!found) return null;

    const rootId = found.parentId ?? found._id;
    const original = found.parentId
      ? await getPublished(ctx, found.parentId)
      : found;
    const forks = await ctx.db
      .query("recipes")
      .withIndex("by_visibility_and_parent", (q) =>
        q.eq("visibility", "public").eq("parentId", rootId),
      )
      .take(MAX_VERSIONS);
    const family = original ? [original, ...forks] : forks;
    // Beyond the limit, the recipe itself may be missing.
    if (!family.some(({ _id }) => _id === found._id)) family.push(found);

    const head = headOf(family);
    const isHead = head._id === found._id;
    const localizedFound = localize(found, lang);
    const localizedHead = isHead ? localizedFound : localize(head, lang);
    return {
      _id: found._id,
      title: localizedFound.title,
      servings: found.servings,
      ingredients: localizedFound.ingredients,
      steps: localizedFound.steps,
      tags: found.tags,
      tagLabels: labelsOf(found.tags, await germanTags(ctx, found.tags), lang),
      ...(localizedFound.language !== undefined
        ? { language: localizedFound.language }
        : {}),
      languages: NO_LANGUAGES,
      ...(found.sourceUrl !== undefined && { sourceUrl: found.sourceUrl }),
      image: await shownImageOf(ctx, found, original),
      rating: ratingOf(found),
      cook: found.owner === OWNER ? await cookName(ctx) : null,
      cooked: await wasCooked(ctx, found),
      head: isHead
        ? null
        : {
            _id: head._id,
            title: localizedHead.title,
            isOriginal: !head.parentId,
          },
      changes: isHead ? null : changesBetween(head, found, lang),
      versions: versionsOf(head, family, lang).filter(
        (other) => other._id !== found._id,
      ),
    };
  },
});

/**
 * The photo of one published recipe, for the kitchen app, where it appears as
 * soon as it is there. Nothing here that `recipe` would not give out.
 */
export const photo = query({
  args: { recipeId: v.string() },
  returns: v.union(imageValidator, v.null()),
  handler: async (ctx, { recipeId }) => {
    const found = await getPublished(ctx, recipeId);
    if (!found) return null;
    const original = found.parentId
      ? await getPublished(ctx, found.parentId)
      : null;
    return await shownImageOf(ctx, found, original);
  },
});
