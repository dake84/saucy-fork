import { v } from "convex/values";
import { query } from "./_generated/server";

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
