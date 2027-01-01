/**
 * What the kitchen app shows its owner, as live queries. They read the same as
 * the routes in http.ts, which stay for pages that were opened before. Anyone
 * but the owner gets null.
 */
import { v } from "convex/values";
import { isOwner } from "./accounts";
import { query, type QueryCtx } from "./_generated/server";
import { findCookName, readSettings } from "./household";
import {
  detailsFields,
  dishValidator,
  listDishes,
  readDetails,
} from "./kitchen";
import { loadCookable } from "./recipes";
import { householdFields, recipeFields } from "./schema";

async function asksOwner(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  return !!identity && isOwner(identity.subject);
}

/** No id is longer, so anything else is not looked up. */
const isRecipeId = (value: string) => /^\w{1,64}$/.test(value);

export const dishes = query({
  args: {},
  returns: v.union(v.object({ dishes: v.array(dishValidator) }), v.null()),
  handler: async (ctx) =>
    (await asksOwner(ctx)) ? { dishes: await listDishes(ctx) } : null,
});

/** `recipe` is null if there is no such recipe. */
export const recipe = query({
  args: { recipeId: v.string() },
  returns: v.union(
    v.object({ recipe: v.union(v.object(recipeFields), v.null()) }),
    v.null(),
  ),
  handler: async (ctx, { recipeId }) => {
    if (!(await asksOwner(ctx))) return null;
    return {
      recipe: isRecipeId(recipeId) ? await loadCookable(ctx, recipeId) : null,
    };
  },
});

/** `details` is null for a recipe that is not the owner's. */
export const details = query({
  args: { recipeId: v.string() },
  returns: v.union(
    v.object({
      details: v.union(
        v.object({ ...detailsFields, takesPhoto: v.boolean() }),
        v.null(),
      ),
    }),
    v.null(),
  ),
  handler: async (ctx, { recipeId }) => {
    if (!(await asksOwner(ctx))) return null;
    const found = isRecipeId(recipeId)
      ? await readDetails(ctx, recipeId)
      : null;
    return { details: found && { ...found, takesPhoto: true } };
  },
});

export const household = query({
  args: {},
  returns: v.union(
    v.object({
      settings: v.union(v.object(householdFields), v.null()),
      name: v.union(v.string(), v.null()),
    }),
    v.null(),
  ),
  handler: async (ctx) =>
    (await asksOwner(ctx))
      ? { settings: await readSettings(ctx), name: await findCookName(ctx) }
      : null,
});
