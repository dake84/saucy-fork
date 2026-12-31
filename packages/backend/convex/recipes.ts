import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { parseRecipe } from "./cooking";
import { imageVariantsValidator, recipeFields } from "./schema";

// One cook per deployment: the WorkOS user in OWNER_WORKOS_USER_ID.
export const OWNER = "owner";

/** A recipe the cook may use: an own one or a published one. */
export async function getCookable(
  ctx: QueryCtx,
  recipeId: string,
): Promise<Doc<"recipes"> | null> {
  const id = ctx.db.normalizeId("recipes", recipeId);
  const recipe = id && (await ctx.db.get("recipes", id));
  if (!recipe) return null;
  const allowed = recipe.owner === OWNER || recipe.visibility === "public";
  return allowed ? recipe : null;
}

/** For the kitchen app, which only the owner can use. */
export const load = internalQuery({
  args: { recipeId: v.string() },
  returns: v.union(v.object(recipeFields), v.null()),
  // Drops everything that is not needed for cooking.
  handler: async (ctx, { recipeId }) =>
    parseRecipe(await getCookable(ctx, recipeId)),
});

/** The id of an own recipe, or null. */
export const findOwn = internalQuery({
  args: { recipeId: v.string() },
  returns: v.union(v.id("recipes"), v.null()),
  handler: async (ctx, { recipeId }) => {
    const id = ctx.db.normalizeId("recipes", recipeId);
    const recipe = id && (await ctx.db.get("recipes", id));
    return recipe?.owner === OWNER ? recipe._id : null;
  },
});

/** Allocates a short-lived upload URL for a recipe photo. */
export const generateImageUploadUrl = internalMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
});

/** Every file a recipe's photo consists of. */
const imageFiles = ({
  imageId,
  imageSourceId,
  imageVariants = [],
}: Partial<Doc<"recipes">>) =>
  [imageId, imageSourceId, ...imageVariants.map(({ id }) => id)].filter(
    (id) => id !== undefined,
  );

/** Deletes files, except those in `keep`. Some may be gone already. */
async function deleteFiles(
  ctx: MutationCtx,
  ids: Id<"_storage">[],
  keep: Id<"_storage">[] = [],
) {
  for (const id of new Set(ids)) {
    if (keep.includes(id)) continue;
    if (await ctx.db.system.get("_storage", id)) await ctx.storage.delete(id);
  }
}

/** Call before a recipe is deleted. */
export const deleteImages = (ctx: MutationCtx, recipe: Doc<"recipes">) =>
  deleteFiles(ctx, imageFiles(recipe));

/**
 * Replaces the photo of a recipe and deletes the files of the old one. Returns
 * false if the recipe is gone. Called by `dishImages.attach`.
 */
export const setImage = internalMutation({
  args: {
    recipeId: v.id("recipes"),
    imageId: v.id("_storage"),
    sourceId: v.optional(v.id("_storage")),
    variants: imageVariantsValidator,
    isAi: v.boolean(),
  },
  returns: v.boolean(),
  handler: async (ctx, { recipeId, imageId, sourceId, variants, isAi }) => {
    const recipe = await ctx.db.get("recipes", recipeId);
    if (!recipe) return false;
    const image = {
      imageId,
      imageSourceId: sourceId,
      imageVariants: variants,
    };
    await deleteFiles(ctx, imageFiles(recipe), imageFiles(image));
    await ctx.db.patch("recipes", recipeId, { ...image, imageIsAi: isAi });
    return true;
  },
});

/** Deletes files that did not become a photo, unless the recipe uses them. */
export const discardImage = internalMutation({
  args: { recipeId: v.id("recipes"), ids: v.array(v.id("_storage")) },
  returns: v.null(),
  handler: async (ctx, { recipeId, ids }) => {
    const recipe = await ctx.db.get("recipes", recipeId);
    await deleteFiles(ctx, ids, recipe ? imageFiles(recipe) : []);
    return null;
  },
});

/** A page of the recipes whose photo has no variants yet. */
export const withoutVariants = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({
    missing: v.array(
      v.object({ recipeId: v.id("recipes"), imageId: v.id("_storage") }),
    ),
    cursor: v.string(),
    isDone: v.boolean(),
  }),
  handler: async (ctx, { cursor }) => {
    const { page, continueCursor, isDone } = await ctx.db
      .query("recipes")
      .paginate({ cursor, numItems: 100 });
    return {
      missing: page.flatMap(({ _id, imageId, imageVariants }) =>
        imageId && !imageVariants ? [{ recipeId: _id, imageId }] : [],
      ),
      cursor: continueCursor,
      isDone,
    };
  },
});

/**
 * For `dishImages.backfill`: gives a photo its variants and `rawId`, a copy of
 * its file, as the new raw one. Deletes the copy and the variants instead if the
 * photo changed meanwhile.
 */
export const setVariants = internalMutation({
  args: {
    recipeId: v.id("recipes"),
    imageId: v.id("_storage"),
    rawId: v.id("_storage"),
    variants: imageVariantsValidator,
  },
  returns: v.null(),
  handler: async (ctx, { recipeId, imageId, rawId, variants }) => {
    const recipe = await ctx.db.get("recipes", recipeId);
    const made = [rawId, ...variants.map(({ id }) => id)];
    if (recipe?.imageId !== imageId) {
      await deleteFiles(ctx, made);
      return null;
    }
    await ctx.db.patch("recipes", recipeId, {
      imageId: rawId,
      imageVariants: variants,
    });
    // Another recipe with the same file still needs it for its own copy. No
    // index, as this runs once over a small cookbook.
    const shared = await ctx.db
      .query("recipes")
      // eslint-disable-next-line @convex-dev/no-filter-in-query
      .filter((q) => q.eq(q.field("imageId"), imageId))
      .first();
    await deleteFiles(
      ctx,
      [
        ...(shared ? [] : [imageId]),
        ...(recipe.imageVariants ?? []).map(({ id }) => id),
      ],
      made,
    );
    return null;
  },
});
