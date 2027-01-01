import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { parseRecipe, sameRecipe, type CookRecipe } from "./cooking";
import { changesValidator, describeChanges } from "./lineage";
import { deleteImages, OWNER, requestPhoto } from "./recipes";
import { recipeFields, talkFields } from "./schema";
import { ratingOf } from "./site";
import { requestTranslation } from "./translate";

// Reached through the routes in http.ts. A guest gets only what `publicOnly` lets
// through; everything else is for the owner.

const MAX_RECIPES = 300;
const MAX_COOKINGS = 500;
const MAX_DISHES = 150;
const MAX_VARIANTS = 100;

/**
 * The cook's own dishes, last cooked first. A dish and its versions share one
 * entry: the version cooked last, or the original while none was cooked.
 */
export const dishes = internalQuery({
  // publicOnly: what anyone may see, without drafts, notes or cooking history.
  args: { publicOnly: v.optional(v.boolean()) },
  returns: v.array(
    v.object({
      recipeId: v.id("recipes"),
      title: v.string(),
      servings: v.number(),
      minutes: v.union(v.number(), v.null()),
      ingredients: v.array(v.string()),
      cookedAt: v.union(v.number(), v.null()),
      notes: v.array(v.string()),
      timesCooked: v.number(),
      rating: v.union(
        v.object({ average: v.number(), count: v.number() }),
        v.null(),
      ),
    }),
  ),
  handler: async (ctx, { publicOnly }) => {
    const own = await ctx.db
      .query("recipes")
      .withIndex("by_owner_and_title", (q) => q.eq("owner", OWNER))
      .take(MAX_RECIPES);
    const recipes = publicOnly
      ? own.filter((recipe) => recipe.visibility === "public")
      : own;
    const cookings = publicOnly
      ? []
      : await ctx.db
          .query("cookings")
          .withIndex("by_owner", (q) => q.eq("owner", OWNER))
          .order("desc")
          .take(MAX_COOKINGS);

    const byId = new Map(recipes.map((recipe) => [recipe._id, recipe]));
    const familyOf = (recipe: Doc<"recipes">) => recipe.parentId ?? recipe._id;
    const families = new Map<
      Id<"recipes">,
      { recipe: Doc<"recipes">; cookedAt: number | null }
    >();
    const timesCooked = new Map<Id<"recipes">, number>();
    for (const { recipeId, _creationTime } of cookings) {
      const recipe = byId.get(recipeId);
      if (!recipe) continue;
      const family = familyOf(recipe);
      timesCooked.set(family, (timesCooked.get(family) ?? 0) + 1);
      if (families.has(family)) continue;
      families.set(familyOf(recipe), { recipe, cookedAt: _creationTime });
    }
    const uncooked = recipes
      .filter((recipe) => !families.has(familyOf(recipe)))
      .sort((a, b) => b._creationTime - a._creationTime);
    for (const recipe of uncooked) {
      const family = familyOf(recipe);
      if (families.has(family)) continue;
      families.set(family, {
        // Without its original, a guest gets the version that the recipe
        // site, and so their list, stands for the dish: the first one.
        recipe:
          byId.get(family) ??
          (publicOnly
            ? [...uncooked]
                .reverse()
                .find((other) => familyOf(other) === family)!
            : recipe),
        cookedAt: null,
      });
    }

    return await Promise.all(
      [...families.values()]
        .slice(0, MAX_DISHES)
        .map(async ({ recipe, cookedAt }) => ({
          recipeId: recipe._id,
          title: recipe.title,
          servings: recipe.servings,
          minutes: recipe.minutes ?? null,
          ingredients: recipe.ingredients.map(({ name }) => name),
          cookedAt,
          notes: cookedAt === null ? [] : await lastNotes(ctx, recipe._id),
          timesCooked: timesCooked.get(familyOf(recipe)) ?? 0,
          rating: ratingOf(recipe),
        })),
    );
  },
});

/** The notes of one evening are stored together, so they share a moment. */
async function lastNotes(
  ctx: QueryCtx,
  recipeId: Id<"recipes">,
): Promise<string[]> {
  const notes = await ctx.db
    .query("notes")
    .withIndex("by_recipe", (q) => q.eq("recipeId", recipeId))
    .order("desc")
    .take(20);
  const own = notes.filter(({ owner }) => owner === OWNER);
  return own
    .filter(({ _creationTime }) => own[0]._creationTime - _creationTime < 1000)
    .map(({ text }) => text)
    .reverse();
}

/**
 * Inserts a published recipe with the talk that led to it, which stays private.
 * A repeated request adds no copy. A variant only counts as the same as another
 * published variant of its original.
 */
async function publishOnce(
  ctx: MutationCtx,
  {
    recipe,
    minutes,
    talk,
    tags,
    language,
    parentId,
    sourceUrl,
  }: {
    recipe: CookRecipe;
    minutes: number;
    talk: Doc<"talks">["lines"];
    tags: string[];
    language?: string;
    parentId?: Id<"recipes">;
    sourceUrl?: string;
  },
): Promise<Id<"recipes">> {
  const namesakes = await ctx.db
    .query("recipes")
    .withIndex("by_owner_and_title", (q) =>
      q.eq("owner", OWNER).eq("title", recipe.title),
    )
    .order("desc")
    .take(20);
  const stored = namesakes.find(
    (other) =>
      (!parentId ||
        (other.visibility === "public" && other.parentId === parentId)) &&
      sameRecipe(other, recipe),
  );
  if (stored) {
    if (stored.minutes !== minutes) {
      await ctx.db.patch("recipes", stored._id, { minutes });
    }
    return stored._id;
  }
  const recipeId = await ctx.db.insert("recipes", {
    ...recipe,
    minutes,
    owner: OWNER,
    tags,
    ...(language !== undefined && { language }),
    visibility: "public",
    ...(parentId && { parentId }),
    ...(sourceUrl !== undefined && { sourceUrl }),
  });
  if (talk.length > 0) {
    await ctx.db.insert("talks", { owner: OWNER, recipeId, lines: talk });
  }
  await requestTranslation(ctx, recipeId);
  // A variant shows the photo of its original.
  if (!parentId) await requestPhoto(ctx, recipeId);
  return recipeId;
}

/**
 * Puts a suggestion into the cookbook. It is public from here on, the talk
 * that led to it is not. A repeated request adds no copy.
 */
export const saveRecipe = internalMutation({
  args: {
    recipe: v.object(recipeFields),
    minutes: v.number(),
    talk: v.array(v.object(talkFields)),
    sourceUrl: v.optional(v.string()),
  },
  returns: v.id("recipes"),
  handler: async (ctx, args) => await publishOnce(ctx, { ...args, tags: [] }),
});

/**
 * Puts an adapted recipe into the cookbook as a variant. All variants hang on
 * the original, also the one of a variant. The adapted recipe stays as it is.
 * A repeated request adds no copy. Null if there is no such own recipe.
 */
export const saveVariant = internalMutation({
  args: {
    sourceId: v.string(),
    recipe: v.object(recipeFields),
    minutes: v.number(),
    talk: v.array(v.object(talkFields)),
  },
  returns: v.union(v.id("recipes"), v.null()),
  handler: async (ctx, { sourceId, ...adapted }) => {
    const source = await getOwn(ctx, sourceId);
    if (!source) return null;
    const original = source.parentId
      ? await getOwn(ctx, source.parentId)
      : source;
    // Nothing changed, or changed back, so there is no variant to keep.
    const unchanged = [source, original].find(
      (known) => known && sameRecipe(known, adapted.recipe),
    );
    if (unchanged) return unchanged._id;
    return await publishOnce(ctx, {
      ...adapted,
      tags: source.tags,
      language: source.language,
      sourceUrl: source.sourceUrl,
      parentId: source.parentId ?? source._id,
    });
  },
});

/** An own recipe to adapt, with its estimated time. */
export const toAdapt = internalQuery({
  // publicOnly: what anyone may see, as for a guest.
  args: { recipeId: v.string(), publicOnly: v.optional(v.boolean()) },
  returns: v.union(
    v.object({
      recipe: v.object(recipeFields),
      minutes: v.union(v.number(), v.null()),
    }),
    v.null(),
  ),
  handler: async (ctx, { recipeId, publicOnly }) => {
    const found = await getOwn(ctx, recipeId);
    if (publicOnly && found?.visibility !== "public") return null;
    const recipe = found && parseRecipe(found);
    return recipe ? { recipe, minutes: found.minutes ?? null } : null;
  },
});

/** The original of a variant and the other variants of the dish. */
async function familyOf(ctx: QueryCtx, recipe: Doc<"recipes">) {
  const originalId = recipe.parentId ?? recipe._id;
  const original = recipe.parentId
    ? await getOwn(ctx, recipe.parentId)
    : recipe;
  // A draft version is one whose changes were taken back.
  const versions = await ctx.db
    .query("recipes")
    .withIndex("by_visibility_and_parent", (q) =>
      q.eq("visibility", "public").eq("parentId", originalId),
    )
    .order("desc")
    .take(MAX_VARIANTS);
  // Deleted originals leave nothing to compare with but the recipe itself.
  const base = original ?? recipe;
  return {
    original:
      original && original._id !== recipe._id
        ? { recipeId: original._id, title: original.title }
        : null,
    variants: versions
      .filter(({ _id, owner }) => owner === OWNER && _id !== recipe._id)
      .map((version) => ({
        recipeId: version._id,
        title: version.title,
        changes: describeChanges(base, version),
      })),
  };
}

/** What only the cook sees next to a recipe. Null for a recipe of others. */
export const details = internalQuery({
  args: { recipeId: v.string() },
  returns: v.union(
    v.object({
      isPublic: v.boolean(),
      talk: v.array(v.object(talkFields)),
      sourceUrl: v.optional(v.string()),
      original: v.union(
        v.object({ recipeId: v.id("recipes"), title: v.string() }),
        v.null(),
      ),
      variants: v.array(
        v.object({
          recipeId: v.id("recipes"),
          title: v.string(),
          changes: changesValidator,
        }),
      ),
    }),
    v.null(),
  ),
  handler: async (ctx, { recipeId }) => {
    const recipe = await getOwn(ctx, recipeId);
    if (!recipe) return null;
    const talks = await ctx.db
      .query("talks")
      .withIndex("by_recipe", (q) => q.eq("recipeId", recipe._id))
      .take(10);
    return {
      isPublic: recipe.visibility === "public",
      ...(recipe.sourceUrl !== undefined && { sourceUrl: recipe.sourceUrl }),
      talk: talks
        .filter(({ owner }) => owner === OWNER)
        .flatMap(({ lines }) => lines),
      ...(await familyOf(ctx, recipe)),
    };
  },
});

async function getOwn(ctx: QueryCtx, recipeId: string) {
  const id = ctx.db.normalizeId("recipes", recipeId);
  const recipe = id && (await ctx.db.get("recipes", id));
  return recipe?.owner === OWNER ? recipe : null;
}

/** Per run, so that a much discussed dish stays within one transaction. */
const BATCH = 200;

/**
 * Deletes one version with everything that hangs on it. Other versions of the
 * dish stay. Returns false if there is no such own recipe.
 */
export const remove = internalMutation({
  args: { recipeId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { recipeId }) => {
    const recipe = await getOwn(ctx, recipeId);
    if (!recipe) return false;
    await deleteImages(ctx, recipe);
    await ctx.db.delete("recipes", recipe._id);
    await ctx.scheduler.runAfter(0, internal.kitchen.clearRemoved, {
      recipeId: recipe._id,
    });
    return true;
  },
});

export const clearRemoved = internalMutation({
  args: { recipeId: v.id("recipes") },
  returns: v.null(),
  handler: async (ctx, { recipeId }) => {
    let more = false;
    const tables = [
      "notes",
      "talks",
      "cookings",
      "comments",
      "recipeIngredients",
    ] as const;
    for (const table of tables) {
      const rows = await ctx.db
        .query(table)
        .withIndex("by_recipe", (q) => q.eq("recipeId", recipeId))
        .take(BATCH);
      for (const { _id } of rows) await ctx.db.delete(table, _id);
      more ||= rows.length === BATCH;
    }
    const ratings = await ctx.db
      .query("ratings")
      .withIndex("by_recipe_and_author", (q) => q.eq("recipeId", recipeId))
      .take(BATCH);
    for (const { _id } of ratings) await ctx.db.delete("ratings", _id);
    more ||= ratings.length === BATCH;
    if (more) {
      await ctx.scheduler.runAfter(0, internal.kitchen.clearRemoved, {
        recipeId,
      });
    }
    return null;
  },
});

/**
 * Publishes what was stored as a draft before recipes were public by default.
 * Run it once after deploying: `npx convex run kitchen:publishDrafts`.
 */
export const publishDrafts = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const drafts = await ctx.db
      .query("recipes")
      .withIndex("by_visibility", (q) => q.eq("visibility", "draft"))
      .take(BATCH);
    let published = 0;
    for (const { _id, owner, parentId } of drafts) {
      if (owner !== OWNER) continue;
      // A version without a cooking is one whose changes were taken back.
      const cooking = await ctx.db
        .query("cookings")
        .withIndex("by_recipe", (q) => q.eq("recipeId", _id))
        .first();
      if (parentId && !cooking) continue;
      await ctx.db.patch("recipes", _id, { visibility: "public" });
      await requestTranslation(ctx, _id);
      published++;
    }
    if (drafts.length === BATCH && published > 0) {
      await ctx.scheduler.runAfter(0, internal.kitchen.publishDrafts, {});
    }
    return published;
  },
});
