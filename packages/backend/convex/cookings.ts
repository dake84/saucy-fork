import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { sameRecipe, type CookRecipe } from "./cooking";
import { deleteImages, getCookable, OWNER, requestPhoto } from "./recipes";
import { sampleRecipe } from "./sampleRecipe";
import { recipeFields } from "./schema";
import { requestTranslation, untranslated } from "./translate";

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
  await requestPhoto(ctx, id);
  await requestTranslation(ctx, id);
  return await ctx.db.get("recipes", id);
}

/** Stores a new text of a recipe. Its translations are of the old one. */
async function rewrite(
  ctx: MutationCtx,
  recipeId: Id<"recipes">,
  recipe: CookRecipe,
  fields: { visibility?: "public" } = {},
) {
  const stored = await ctx.db.get("recipes", recipeId);
  const changed = !stored || !sameRecipe(stored, recipe);
  await ctx.db.patch("recipes", recipeId, {
    ...recipe,
    ...fields,
    ...(changed && untranslated),
  });
  if (changed || stored.visibility !== "public") {
    await requestTranslation(ctx, recipeId);
  }
}

/**
 * Records a finished cooking. Cooked with changes, it becomes a new version
 * linked to the original; the original itself never changes. Sent again, for
 * example because the answer got lost, it replaces what was stored before.
 */
export const record = internalMutation({
  args: {
    sessionId: v.string(),
    recipeId: v.union(v.string(), v.null()),
    recipe: v.object(recipeFields),
    notes: v.array(v.string()),
    draft: v.union(v.object(recipeFields), v.null()),
  },
  /**
   * The version that was cooked, so that the app can give it a photo. Null if
   * it is not published, as no page would show one.
   */
  returns: v.union(v.id("recipes"), v.null()),
  handler: async (ctx, args) => {
    const { sessionId, recipe, notes, draft } = args;
    const recorded = await ctx.db
      .query("cookings")
      .withIndex("by_owner_and_session", (q) =>
        q.eq("owner", OWNER).eq("sessionId", sessionId),
      )
      .first();
    const stored = async <T extends "recipes" | "notes">(
      table: T,
      id: Id<T> | undefined,
    ) => (id && (await ctx.db.get(table, id)) ? id : undefined);

    const cooked =
      args.recipeId === null
        ? await getSample(ctx)
        : await getCookable(ctx, args.recipeId);

    let versionId = await stored("recipes", recorded?.versionId);
    let recipeId: Id<"recipes">;
    if (cooked && sameRecipe(recipe, cooked)) {
      recipeId = cooked._id;
      // The changes were taken back after the version had been stored.
      if (versionId) {
        await ctx.db.patch("recipes", versionId, { visibility: "draft" });
      }
    } else if (versionId) {
      recipeId = versionId;
      await rewrite(ctx, versionId, recipe, { visibility: "public" });
    } else {
      recipeId = versionId = await ctx.db.insert("recipes", {
        ...recipe,
        ...published,
        // All versions hang on the original. Without it, for example because it
        // was deleted meanwhile, the result is kept as a recipe of its own.
        parentId: cooked ? (cooked.parentId ?? cooked._id) : undefined,
        ...(cooked?.sourceUrl !== undefined && {
          sourceUrl: cooked.sourceUrl,
        }),
      });
      await requestTranslation(ctx, versionId);
      // Without its original it is a new dish, not a variant.
      if (!cooked) await requestPhoto(ctx, versionId);
    }
    if (recipeId === versionId) {
      await ctx.scheduler.runAfter(TALK_DELAY, internal.talks.keepCooking, {
        sessionId,
        recipeId,
      });
    }

    for (const id of recorded?.noteIds ?? []) {
      if (await stored("notes", id)) await ctx.db.delete("notes", id);
    }
    const noteIds: Id<"notes">[] = [];
    for (const text of notes) {
      noteIds.push(
        await ctx.db.insert("notes", { owner: OWNER, recipeId, text }),
      );
    }

    let draftId = await stored("recipes", recorded?.draftId);
    if (draft && draftId) await rewrite(ctx, draftId, draft);
    else if (draft) {
      draftId = await ctx.db.insert("recipes", { ...draft, ...published });
      await requestPhoto(ctx, draftId);
      await requestTranslation(ctx, draftId);
    } else if (draftId) {
      const dropped = await ctx.db.get("recipes", draftId);
      if (dropped) await deleteImages(ctx, dropped);
      await ctx.db.delete("recipes", draftId);
      draftId = undefined;
    }

    const cooking = { recipeId, versionId, noteIds, draftId };
    if (recorded) await ctx.db.patch("cookings", recorded._id, cooking);
    else {
      await ctx.db.insert("cookings", { owner: OWNER, sessionId, ...cooking });
    }
    const kept = await ctx.db.get("recipes", recipeId);
    return kept?.visibility === "public" ? recipeId : null;
  },
});
