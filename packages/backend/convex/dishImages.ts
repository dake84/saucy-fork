"use node";
/**
 * Attaches photos to recipes. The raw file is kept and never delivered; the
 * pages get the variants made from it here. With R2 set up, all files of a photo
 * end up there, and Convex storage only takes in the uploads.
 */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, type ActionCtx } from "./_generated/server";
import { makeVariants } from "./imageVariants";
import { r2Buckets, type R2Image } from "./photoStore";

type Variant = { id: Id<"_storage">; width: number };

/** What `recipes.inStorage` returns. */
type InStorage = {
  found: {
    recipeId: Id<"recipes">;
    imageId: Id<"_storage">;
    imageSourceId?: Id<"_storage">;
    imageVariants?: Variant[];
  }[];
  cursor: string;
  isDone: boolean;
};

async function loadImage(ctx: ActionCtx, id: Id<"_storage">): Promise<Blob> {
  const blob = await ctx.storage.get(id);
  if (!blob) throw new Error("Image not found in storage");
  return blob;
}

/** Names the objects of a photo before they exist, so all can be deleted. */
const newR2Image = (hasSource: boolean, widths: number[]): R2Image => ({
  raw: crypto.randomUUID(),
  ...(hasSource ? { source: crypto.randomUUID() } : {}),
  variants: widths.map((width) => ({
    key: `${crypto.randomUUID()}-${width}.webp`,
    width,
  })),
});

/**
 * A key names one content for good, so a browser may keep it. A shared cache in
 * front of a custom domain drops it after a day, because deleting the object
 * does not purge the copy there.
 */
const CACHE_CONTROL = "public, max-age=31536000, s-maxage=86400";

async function uploadToR2(
  ctx: ActionCtx,
  buckets: NonNullable<ReturnType<typeof r2Buckets>>,
  image: R2Image,
  raw: Blob,
  source: Blob | null,
  variants: Blob[],
) {
  await buckets.private.store(ctx, raw, { key: image.raw, type: raw.type });
  if (source && image.source) {
    const key = image.source;
    await buckets.private.store(ctx, source, { key, type: source.type });
  }
  for (const [i, { key }] of image.variants.entries()) {
    await buckets.public.store(ctx, variants[i], {
      key,
      type: "image/webp",
      cacheControl: CACHE_CONTROL,
    });
  }
}

const render = async (raw: Blob) =>
  (await makeVariants(new Uint8Array(await raw.arrayBuffer()))).map(
    ({ width, data }) => ({
      width,
      blob: new Blob([data], { type: "image/webp" }),
    }),
  );

async function storeVariants(ctx: ActionCtx, raw: Blob): Promise<Variant[]> {
  const made = await render(raw);
  const variants: Variant[] = [];
  try {
    for (const { width, blob } of made) {
      const id = await ctx.storage.store(blob);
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
    const sources = sourceId === undefined ? [] : [sourceId];
    let variants: Variant[] = [];
    let r2Image: R2Image | undefined;
    try {
      // In here, so that the uploads are deleted if R2 is set up wrongly.
      const buckets = r2Buckets();
      const raw = await loadImage(ctx, imageId);
      let photo;
      if (buckets) {
        const source =
          sourceId === undefined ? null : await loadImage(ctx, sourceId);
        const made = await render(raw);
        r2Image = newR2Image(
          source !== null,
          made.map(({ width }) => width),
        );
        const blobs = made.map(({ blob }) => blob);
        await uploadToR2(ctx, buckets, r2Image, raw, source, blobs);
        photo = { r2Image };
      } else {
        variants = await storeVariants(ctx, raw);
        photo = {
          imageId,
          ...(sourceId === undefined ? {} : { imageSourceId: sourceId }),
          imageVariants: variants,
        };
      }
      const attached: boolean = await ctx.runMutation(
        internal.recipes.setImage,
        {
          recipeId,
          photo,
          // In R2 now, so the files in Convex storage are done with.
          uploads: buckets ? [imageId, ...sources] : [],
          isAi,
        },
      );
      if (!attached) throw new Error(`Recipe ${recipeId} not found`);
    } catch (error) {
      await ctx.runMutation(internal.recipes.discardImage, {
        recipeId,
        ids: [imageId, ...sources, ...variants.map(({ id }) => id)],
        ...(r2Image ? { r2Image } : {}),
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
 * With R2 set up, `migrateToR2` does this too.
 */
export const backfill = internalAction({
  args: {},
  returns: v.object({ processed: v.number(), failed: v.number() }),
  handler: async (ctx) => {
    let processed = 0;
    let failed = 0;
    let cursor: string | null = null;
    for (;;) {
      const page: InStorage = await ctx.runQuery(internal.recipes.inStorage, {
        cursor,
      });
      for (const { recipeId, imageId, imageVariants } of page.found) {
        if (imageVariants) continue;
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

/**
 * Moves the photos in Convex storage to R2: the raw files to the private bucket,
 * the variants to the public one, then deletes them in Convex. Safe to run
 * again: it only takes what is still in Convex. Run it by hand once the R2
 * variables are set: `npx convex run dishImages:migrateToR2`.
 */
export const migrateToR2 = internalAction({
  args: {},
  returns: v.object({ moved: v.number(), failed: v.number() }),
  handler: async (ctx) => {
    const buckets = r2Buckets();
    if (!buckets) throw new Error("R2 is not set up");
    let moved = 0;
    let failed = 0;
    let cursor: string | null = null;
    for (;;) {
      const page: InStorage = await ctx.runQuery(internal.recipes.inStorage, {
        cursor,
      });
      for (const found of page.found) {
        const { recipeId, imageId, imageSourceId, imageVariants } = found;
        let r2Image: R2Image | undefined;
        try {
          const raw = await loadImage(ctx, imageId);
          const source =
            imageSourceId === undefined
              ? null
              : await loadImage(ctx, imageSourceId);
          // Copied as they are. A photo from before there were any gets them.
          let made: { width: number; blob: Blob }[] = [];
          if (imageVariants) {
            for (const { id, width } of imageVariants) {
              made.push({ width, blob: await loadImage(ctx, id) });
            }
          } else {
            made = await render(raw);
          }
          r2Image = newR2Image(
            source !== null,
            made.map(({ width }) => width),
          );
          const blobs = made.map(({ blob }) => blob);
          await uploadToR2(ctx, buckets, r2Image, raw, source, blobs);
          const done: boolean = await ctx.runMutation(
            internal.recipes.moveImage,
            { recipeId, imageId, r2Image },
          );
          if (done) moved++;
        } catch (error) {
          console.error(`Photo of recipe ${recipeId} failed`, error);
          failed++;
          if (r2Image) {
            await ctx.runMutation(internal.recipes.discardImage, {
              recipeId,
              ids: [],
              r2Image,
            });
          }
        }
      }
      if (page.isDone) return { moved, failed };
      cursor = page.cursor;
    }
  },
});
