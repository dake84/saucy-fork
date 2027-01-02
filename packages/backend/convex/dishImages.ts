"use node";
/**
 * Attaches photos to recipes. The raw file is kept and never delivered; the
 * pages get the variants made from it here. With R2 set up, all files of a photo
 * end up there, and Convex storage only takes in the uploads.
 */
import {
  CopyObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, type ActionCtx } from "./_generated/server";
import {
  aiNoteFor,
  aiNoteOf,
  hasAiNote,
  makeVariants,
  withoutMetadata,
  type AiNote,
} from "./imageVariants";
import { keysOf, r2Buckets, type Bucket, type R2Image } from "./photoStore";
import { reportError } from "./monitoring";
import { extractCyanCutout } from "./studioBackdrop";

type Variant = { id: Id<"_storage">; width: number };

/** What `recipes.inStorage` returns. */
type InStorage = {
  found: {
    recipeId: Id<"recipes">;
    imageId: Id<"_storage">;
    imageSourceId?: Id<"_storage">;
    imageVariants?: Variant[];
    imageIsAi?: boolean;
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

type Buckets = NonNullable<ReturnType<typeof r2Buckets>>;

/**
 * The only metadata of our own on an object, so that the Cloudflare dashboard
 * leads from a file to its recipe. Nothing else about the recipe goes on it.
 */
const metadataOf = (recipeId: Id<"recipes">) => ({ "recipe-id": recipeId });

/** As `R2.store`, which cannot set metadata of our own. */
async function putObject(
  ctx: ActionCtx,
  r2: Buckets[Bucket],
  recipeId: Id<"recipes">,
  key: string,
  file: Blob,
  headers: { type: string; cacheControl?: string },
) {
  await r2.client.send(
    new PutObjectCommand({
      Bucket: r2.config.bucket,
      Key: key,
      Body: new Uint8Array(await file.arrayBuffer()),
      ContentType: headers.type,
      CacheControl: headers.cacheControl,
      Metadata: metadataOf(recipeId),
    }),
  );
  // So that the component knows the object.
  await r2.syncMetadata(ctx, key);
}

async function uploadToR2(
  ctx: ActionCtx,
  buckets: Buckets,
  recipeId: Id<"recipes">,
  image: R2Image,
  raw: Blob,
  source: Blob | null,
  variants: Blob[],
) {
  await putObject(ctx, buckets.private, recipeId, image.raw, raw, {
    type: raw.type,
  });
  if (source && image.source) {
    const type = source.type;
    await putObject(ctx, buckets.private, recipeId, image.source, source, {
      type,
    });
  }
  await uploadVariants(ctx, buckets, recipeId, image.variants, variants);
}

async function uploadVariants(
  ctx: ActionCtx,
  buckets: Buckets,
  recipeId: Id<"recipes">,
  keys: R2Image["variants"],
  variants: Blob[],
) {
  for (const [i, { key }] of keys.entries()) {
    await putObject(ctx, buckets.public, recipeId, key, variants[i], {
      type: "image/webp",
      cacheControl: CACHE_CONTROL,
    });
  }
}

const render = async (raw: Blob, note: AiNote | undefined) =>
  (await makeVariants(new Uint8Array(await raw.arrayBuffer()), note)).map(
    ({ width, data }) => ({
      width,
      blob: new Blob([data], { type: "image/webp" }),
    }),
  );

async function storeVariants(
  ctx: ActionCtx,
  raw: Blob,
  note: AiNote | undefined,
): Promise<Variant[]> {
  const made = await render(raw, note);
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
 * Stores a copy of a cook's photo that says nothing about where, when or with
 * what it was taken, for a provider that reads it from its public address.
 */
export const providerCopy = internalAction({
  args: { sourceId: v.id("_storage") },
  returns: v.id("_storage"),
  handler: async (ctx, { sourceId }): Promise<Id<"_storage">> => {
    const source = await loadImage(ctx, sourceId);
    const { data, type } = await withoutMetadata(
      new Uint8Array(await source.arrayBuffer()),
    );
    return await ctx.storage.store(new Blob([data], { type }));
  },
});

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
    /** A copy of an AI edit: the cook's photo stayed where it was copied from. */
    isEdit: v.optional(v.boolean()),
    /**
     * Set for Nano Banana fallback images painted on a flat #00D4FF cyan
     * background so the server keys out the cyan into a transparent PNG cutout.
     */
    chromaKey: v.optional(v.boolean()),
    /** For `recipeCopy`, kept with the photo. */
    copiedImage: v.optional(v.string()),
    /**
     * For a generated photo nobody asked for: a recipe that has one by now, or
     * is gone, is left alone and the new files are deleted.
     */
    onlyIfNone: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const {
      recipeId,
      imageId,
      sourceId,
      isAi,
      isEdit,
      chromaKey,
      copiedImage,
    } = args;
    const { onlyIfNone } = args;
    const sources = sourceId === undefined ? [] : [sourceId];
    let variants: Variant[] = [];
    let cutoutId: Id<"_storage"> | undefined;
    let r2Image: R2Image | undefined;
    const note = aiNoteOf(isAi, sourceId !== undefined || isEdit === true);
    const discard = () =>
      ctx.runMutation(internal.recipes.discardImage, {
        recipeId,
        ids: [
          imageId,
          ...(cutoutId ? [cutoutId] : []),
          ...sources,
          ...variants.map(({ id }) => id),
        ],
        ...(r2Image ? { r2Image } : {}),
      });
    try {
      // In here, so that the uploads are deleted if R2 is set up wrongly.
      const buckets = r2Buckets();
      let raw = await loadImage(ctx, imageId);
      let storedRawId = imageId;
      if (chromaKey) {
        const extracted = await extractCyanCutout(
          new Uint8Array(await raw.arrayBuffer()),
        );
        if (extracted) {
          raw = new Blob([extracted], { type: "image/png" });
          if (!buckets) {
            cutoutId = await ctx.storage.store(raw);
            storedRawId = cutoutId;
          }
        }
      }
      let photo;
      if (buckets) {
        const source =
          sourceId === undefined ? null : await loadImage(ctx, sourceId);
        const made = await render(raw, note);
        r2Image = newR2Image(
          source !== null,
          made.map(({ width }) => width),
        );
        const blobs = made.map(({ blob }) => blob);
        await uploadToR2(ctx, buckets, recipeId, r2Image, raw, source, blobs);
        photo = { r2Image };
      } else {
        variants = await storeVariants(ctx, raw, note);
        photo = {
          imageId: storedRawId,
          ...(sourceId === undefined ? {} : { imageSourceId: sourceId }),
          imageVariants: variants,
        };
      }
      const attached: boolean = await ctx.runMutation(
        internal.recipes.setImage,
        {
          recipeId,
          photo,
          // In R2 now (or replaced by extracted cutout), drop old upload(s).
          uploads: buckets
            ? [imageId, ...sources]
            : cutoutId
              ? [imageId]
              : [],
          isAi,
          isEdit,
          copiedImage,
          onlyIfNone,
        },
      );
      if (!attached) {
        if (!onlyIfNone) throw new Error(`Recipe ${recipeId} not found`);
        await discard();
      }
    } catch (error) {
      await discard();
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
      for (const found of page.found) {
        const { recipeId, imageId, imageVariants } = found;
        if (imageVariants) continue;
        let variants: Variant[] = [];
        let rawId: Id<"_storage"> | undefined;
        try {
          const raw = await loadImage(ctx, imageId);
          const note = aiNoteOf(
            found.imageIsAi,
            found.imageSourceId !== undefined,
          );
          variants = await storeVariants(ctx, raw, note);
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
          await reportError(error, "dishImages:backfill");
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
          // For copies without the AI note there is `addAiNotes`.
          let made: { width: number; blob: Blob }[] = [];
          if (imageVariants) {
            for (const { id, width } of imageVariants) {
              made.push({ width, blob: await loadImage(ctx, id) });
            }
          } else {
            const note = aiNoteOf(found.imageIsAi, source !== null);
            made = await render(raw, note);
          }
          r2Image = newR2Image(
            source !== null,
            made.map(({ width }) => width),
          );
          const blobs = made.map(({ blob }) => blob);
          await uploadToR2(ctx, buckets, recipeId, r2Image, raw, source, blobs);
          const done: boolean = await ctx.runMutation(
            internal.recipes.moveImage,
            { recipeId, imageId, r2Image },
          );
          if (done) moved++;
        } catch (error) {
          console.error(`Photo of recipe ${recipeId} failed`, error);
          await reportError(error, "dishImages:migrateToR2");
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

/** What `recipes.aiPhotos` returns. */
type AiPhotos = {
  found: {
    recipeId: Id<"recipes">;
    imageId?: Id<"_storage">;
    imageSourceId?: Id<"_storage">;
    imageVariants?: Variant[];
    r2Image?: R2Image;
    imageIsAiEdit?: boolean;
  }[];
  cursor: string;
  isDone: boolean;
};

async function download(
  buckets: Buckets,
  bucket: "public" | "private",
  key: string,
): Promise<Blob> {
  const response = await fetch(await buckets[bucket].getUrl(key));
  if (!response.ok) throw new Error(`R2 answered ${response.status}`);
  return await response.blob();
}

async function allNoted(files: Blob[], note: AiNote) {
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!(await hasAiNote(bytes, note))) return false;
  }
  return true;
}

/** Remakes the variants of one photo in Convex storage, if they need it. */
async function noteStored(
  ctx: ActionCtx,
  recipeId: Id<"recipes">,
  imageId: Id<"_storage">,
  from: Variant[],
  note: AiNote,
) {
  const files: Blob[] = [];
  for (const { id } of from) files.push(await loadImage(ctx, id));
  if (await allNoted(files, note)) return false;
  const to = await storeVariants(ctx, await loadImage(ctx, imageId), note);
  try {
    return await ctx.runMutation(internal.recipes.swapVariants, {
      recipeId,
      from: { stored: from },
      to: { stored: to },
    });
  } catch (error) {
    await ctx.runMutation(internal.recipes.discardImage, {
      recipeId,
      ids: to.map(({ id }) => id),
    });
    throw error;
  }
}

/** The same in R2. The raw photo and the source are only read. */
async function noteInR2(
  ctx: ActionCtx,
  recipeId: Id<"recipes">,
  { raw, variants: from }: R2Image,
  note: AiNote,
) {
  const buckets = r2Buckets();
  if (!buckets) throw new Error("The photo is in R2, but R2 is not set up");
  const files: Blob[] = [];
  for (const { key } of from) {
    files.push(await download(buckets, "public", key));
  }
  if (await allNoted(files, note)) return false;
  const made = await render(await download(buckets, "private", raw), note);
  const to = newR2Image(
    false,
    made.map(({ width }) => width),
  ).variants;
  try {
    const blobs = made.map(({ blob }) => blob);
    await uploadVariants(ctx, buckets, recipeId, to, blobs);
    return await ctx.runMutation(internal.recipes.swapVariants, {
      recipeId,
      from: { r2: from },
      to: { r2: to },
    });
  } catch (error) {
    await ctx.runMutation(internal.recipes.dropVariants, {
      recipeId,
      variants: to,
    });
    throw error;
  }
}

/**
 * Remakes the variants of generated photos that lack the AI note, in R2 and in
 * Convex storage, and deletes the old files. Safe to run again: it leaves alone
 * what has the note. Run it by hand once after deploying:
 * `npx convex run dishImages:addAiNotes`
 */
export const addAiNotes = internalAction({
  args: {},
  returns: v.object({ remade: v.number(), failed: v.number() }),
  handler: async (ctx) => {
    let remade = 0;
    let failed = 0;
    let cursor: string | null = null;
    for (;;) {
      const page: AiPhotos = await ctx.runQuery(internal.recipes.aiPhotos, {
        cursor,
      });
      for (const found of page.found) {
        const { recipeId, imageId, imageSourceId, imageVariants } = found;
        const { r2Image, imageIsAiEdit } = found;
        const hasSource =
          (r2Image?.source ?? imageSourceId) !== undefined ||
          imageIsAiEdit === true;
        const note = aiNoteFor(hasSource);
        try {
          let done = false;
          if (r2Image) {
            done = await noteInR2(ctx, recipeId, r2Image, note);
          } else if (imageId && imageVariants) {
            // Without variants nothing is shown; `backfill` makes them.
            done = await noteStored(
              ctx,
              recipeId,
              imageId,
              imageVariants,
              note,
            );
          }
          if (done) remade++;
        } catch (error) {
          console.error(`Photo of recipe ${recipeId} failed`, error);
          await reportError(error, "dishImages:addAiNotes");
          failed++;
        }
      }
      if (page.isDone) return { remade, failed };
      cursor = page.cursor;
    }
  },
});

/** What `recipes.r2Photos` returns. */
type R2Photos = {
  found: { recipeId: Id<"recipes">; r2Image: R2Image }[];
  cursor: string;
  isDone: boolean;
};

/**
 * Gives an object its recipe id by copying it onto itself, which keeps the
 * bytes. A copy with new metadata drops the headers it is not given, so they
 * are read first and passed on. Returns false if the object has the id already.
 */
async function tagObject(
  ctx: ActionCtx,
  r2: Buckets[Bucket],
  recipeId: Id<"recipes">,
  key: string,
) {
  const Bucket = r2.config.bucket;
  const head = await r2.client.send(
    new HeadObjectCommand({ Bucket, Key: key }),
  );
  const metadata = metadataOf(recipeId);
  const has = Object.entries(head.Metadata ?? {});
  if (has.length === 1 && head.Metadata?.["recipe-id"] === recipeId) {
    return false;
  }
  await r2.client.send(
    new CopyObjectCommand({
      Bucket,
      Key: key,
      CopySource: `${Bucket}/${encodeURIComponent(key)}`,
      MetadataDirective: "REPLACE",
      Metadata: metadata,
      ContentType: head.ContentType,
      CacheControl: head.CacheControl,
      ContentDisposition: head.ContentDisposition,
      ContentEncoding: head.ContentEncoding,
      ContentLanguage: head.ContentLanguage,
    }),
  );
  await r2.syncMetadata(ctx, key);
  return true;
}

/**
 * Puts the recipe id on the R2 objects uploaded before they got one. Safe to
 * run again: it leaves alone what has it. Run it by hand once after deploying:
 * `npx convex run dishImages:addRecipeIds`
 */
export const addRecipeIds = internalAction({
  args: {},
  returns: v.object({ tagged: v.number(), failed: v.number() }),
  handler: async (ctx) => {
    const buckets = r2Buckets();
    if (!buckets) throw new Error("R2 is not set up");
    let tagged = 0;
    let failed = 0;
    let cursor: string | null = null;
    for (;;) {
      const page: R2Photos = await ctx.runQuery(internal.recipes.r2Photos, {
        cursor,
      });
      for (const { recipeId, r2Image } of page.found) {
        for (const { bucket, key } of keysOf(r2Image)) {
          try {
            if (await tagObject(ctx, buckets[bucket], recipeId, key)) tagged++;
          } catch (error) {
            console.error(`A photo file of recipe ${recipeId} failed`, error);
            await reportError(error, "dishImages:addRecipeIds");
            failed++;
          }
        }
      }
      if (page.isDone) return { tagged, failed };
      cursor = page.cursor;
    }
  },
});
