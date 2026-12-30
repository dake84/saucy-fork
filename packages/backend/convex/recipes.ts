import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";

/** Public list for the recipe site: only published recipes, no owner data. */
export const listPublic = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("recipes"),
      title: v.string(),
      tags: v.array(v.string()),
      servings: v.number(),
    }),
  ),
  handler: async (ctx) => {
    const recipes = await ctx.db
      .query("recipes")
      .withIndex("by_visibility", (q) => q.eq("visibility", "public"))
      .order("desc")
      .take(50);
    return recipes.map(({ _id, title, tags, servings }) => ({
      _id,
      title,
      tags,
      servings,
    }));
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
