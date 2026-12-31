"use node";
/**
 * Attaches photos to recipes. The raw file stays in storage and is never
 * delivered; the pages get the variants made from it here.
 */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, type ActionCtx } from "./_generated/server";
import { makeVariants } from "./imageVariants";

type Variant = { id: Id<"_storage">; width: number };

async function loadImage(ctx: ActionCtx, id: Id<"_storage">): Promise<Blob> {
  const blob = await ctx.storage.get(id);
  if (!blob) throw new Error("Image not found in storage");
  return blob;
}

async function storeVariants(ctx: ActionCtx, raw: Blob): Promise<Variant[]> {
  const made = await makeVariants(new Uint8Array(await raw.arrayBuffer()));
  const variants: Variant[] = [];
  try {
    for (const { width, data } of made) {
      const id = await ctx.storage.store(
        new Blob([data], { type: "image/webp" }),
      );
      variants.push({ id, width });
    }
  } catch (error) {
    for (const { id } of variants) await ctx.storage.delete(id);
    throw error;
  }
  return variants;
}

/**
 * Makes an uploaded or generated file the photo of a recipe, replacing the one
 * before. If that fails, the new files are deleted. By hand, after uploading to
 * `recipes:generateImageUploadUrl`:
 * `npx convex run dishImages:attach '{"recipeId":"…","imageId":"…","isAi":false}'`
 */
export const attach = internalAction({
  args: {
    recipeId: v.id("recipes"),
    imageId: v.id("_storage"),
    /** The cook's own photo that a generated picture was made from. */
    sourceId: v.optional(v.id("_storage")),
    isAi: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, { recipeId, imageId, sourceId, isAi }) => {
    const source = sourceId === undefined ? {} : { sourceId };
    let variants: Variant[] = [];
    try {
      variants = await storeVariants(ctx, await loadImage(ctx, imageId));
      const attached: boolean = await ctx.runMutation(
        internal.recipes.setImage,
        { recipeId, imageId, ...source, variants, isAi },
      );
      if (!attached) throw new Error(`Recipe ${recipeId} not found`);
    } catch (error) {
      await ctx.runMutation(internal.recipes.discardImage, {
        recipeId,
        ids: [
          imageId,
          ...(sourceId === undefined ? [] : [sourceId]),
          ...variants.map(({ id }) => id),
        ],
      });
      throw error;
    }
    return null;
  },
});

/**
 * Makes the variants for photos stored before there were any; the file there is
 * becomes the raw one. It is stored anew and the old file deleted, because the
 * pages showed its URL, which works as long as the file exists. Safe to run
 * again: it only takes what is still missing. Run it once after deploying: `npx convex run dishImages:backfill`.
 */
export const backfill = internalAction({
  args: {},
  returns: v.object({ processed: v.number(), failed: v.number() }),
  handler: async (ctx) => {
    let processed = 0;
    let failed = 0;
    let cursor: string | null = null;
    for (;;) {
      const page: {
        missing: { recipeId: Id<"recipes">; imageId: Id<"_storage"> }[];
        cursor: string;
        isDone: boolean;
      } = await ctx.runQuery(internal.recipes.withoutVariants, { cursor });
      for (const { recipeId, imageId } of page.missing) {
        let variants: Variant[] = [];
        let rawId: Id<"_storage"> | undefined;
        try {
          const raw = await loadImage(ctx, imageId);
          variants = await storeVariants(ctx, raw);
          rawId = await ctx.storage.store(raw);
          await ctx.runMutation(internal.recipes.setVariants, {
            recipeId,
            imageId,
            rawId,
            variants,
          });
          processed++;
        } catch (error) {
          console.error(`Photo of recipe ${recipeId} failed`, error);
          failed++;
          // What was stored would stay without a recipe that uses it.
          await ctx.runMutation(internal.recipes.discardImage, {
            recipeId,
            ids: [
              ...(rawId === undefined ? [] : [rawId]),
              ...variants.map(({ id }) => id),
            ],
          });
        }
      }
      if (page.isDone) return { processed, failed };
      cursor = page.cursor;
    }
  },
});
