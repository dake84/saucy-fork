import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { sameRecipe } from "./cooking";
import { getCookable, OWNER } from "./recipes";
import { sampleRecipe } from "./sampleRecipe";
import { recipeFields } from "./schema";

// Recipes are public from the start. Notes and talks never are.
const published = {
  owner: OWNER,
  tags: [],
  visibility: "public" as const,
};

/** The app may still be sending the last sentences when a cooking ends. */
const TALK_DELAY = 60_000;

/** The sample recipe, stored the first time it is cooked. */
async function getSample(ctx: MutationCtx): Promise<Doc<"recipes"> | null> {
  // Versions share the title, so the original is the oldest entry.
  const stored = await ctx.db
    .query("recipes")
    .withIndex("by_owner_and_title", (q) =>
      q.eq("owner", OWNER).eq("title", sampleRecipe.title),
    )
    .first();
  if (stored) return stored;
  const id = await ctx.db.insert("recipes", { ...sampleRecipe, ...published });
  return await ctx.db.get("recipes", id);
}

/**
 * Records a finished cooking. Cooked with changes, it becomes a new version
 * linked to the original; the original itself never changes.
 */
export const record = internalMutation({
  args: {
    sessionId: v.string(),
    recipeId: v.union(v.string(), v.null()),
    recipe: v.object(recipeFields),
    notes: v.array(v.string()),
    draft: v.union(v.object(recipeFields), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { sessionId, recipe, notes, draft } = args;
    const recorded = await ctx.db
      .query("cookings")
      .withIndex("by_owner_and_session", (q) =>
        q.eq("owner", OWNER).eq("sessionId", sessionId),
      )
      .first();
    if (recorded) return null;

    const cooked =
      args.recipeId === null
        ? await getSample(ctx)
        : await getCookable(ctx, args.recipeId);

    let recipeId: Id<"recipes">;
    if (cooked && sameRecipe(recipe, cooked)) recipeId = cooked._id;
    else {
      recipeId = await ctx.db.insert("recipes", {
        ...recipe,
        ...published,
        // All versions hang on the original. Without it, for example because it
        // was deleted meanwhile, the result is kept as a recipe of its own.
        parentId: cooked ? (cooked.parentId ?? cooked._id) : undefined,
      });
      await ctx.scheduler.runAfter(TALK_DELAY, internal.talks.keepCooking, {
        sessionId,
        recipeId,
      });
    }

    await ctx.db.insert("cookings", { owner: OWNER, sessionId, recipeId });
    for (const text of notes) {
      await ctx.db.insert("notes", { owner: OWNER, recipeId, text });
    }
    if (draft) await ctx.db.insert("recipes", { ...draft, ...published });
    return null;
  },
});
