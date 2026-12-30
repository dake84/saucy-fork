import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type QueryCtx,
} from "./_generated/server";
import { parseRecipe } from "./cooking";
import { recipeFields } from "./schema";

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

/** Attaches an uploaded photo to a recipe, replacing any previous one. */
export const setImage = internalMutation({
  args: {
    recipeId: v.id("recipes"),
    imageId: v.id("_storage"),
    isAi: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, { recipeId, imageId, isAi }) => {
    const recipe = await ctx.db.get("recipes", recipeId);
    if (!recipe) throw new Error(`Recipe ${recipeId} not found`);
    if (recipe.imageId && recipe.imageId !== imageId) {
      await ctx.storage.delete(recipe.imageId);
    }
    await ctx.db.patch("recipes", recipeId, { imageId, imageIsAi: isAi });
    return null;
  },
});
