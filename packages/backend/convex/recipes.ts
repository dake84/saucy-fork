import { v, type Infer } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  env,
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { isPremium } from "./accounts";
import { parseRecipe } from "./cooking";
import { photoGroundValidator } from "./dishPhotoPrompt";
import { internal } from "./_generated/api";
import { deleteObjects, keysOf } from "./photoStore";
import {
  imageVariantsValidator,
  r2ImageValidator,
  recipeFields,
} from "./schema";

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

export async function loadCookable(
  ctx: QueryCtx,
  recipeId: string,
  publicOnly?: boolean,
) {
  const found = await getCookable(ctx, recipeId);
  if (publicOnly && found?.visibility !== "public") return null;
  return parseRecipe(found);
}

/** For the kitchen app. A guest must be given `publicOnly`. */
export const load = internalQuery({
  // publicOnly: no drafts, as if there were no such recipe.
  args: { recipeId: v.string(), publicOnly: v.optional(v.boolean()) },
  returns: v.union(v.object(recipeFields), v.null()),
  // Drops everything that is not needed for cooking.
  handler: (ctx, { recipeId, publicOnly }) =>
    loadCookable(ctx, recipeId, publicOnly),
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

export const hasPhoto = ({ imageId, imageVariants, r2Image }: Doc<"recipes">) =>
  imageId !== undefined || !!imageVariants?.length || r2Image !== undefined;

/**
 * Call after a new dish was saved: its photo is generated in the background.
 * Without `TREG_TOKEN` nothing happens.
 */
export async function requestPhoto(ctx: MutationCtx, recipeId: Id<"recipes">) {
  if (!env.TREG_TOKEN) return;
  // Decided now: the scheduled action does not know who is signed in.
  const identity = await ctx.auth.getUserIdentity();
  await ctx.scheduler.runAfter(0, internal.dishPhoto.generateForRecipe, {
    recipeId,
    premium: !!identity && isPremium(identity.subject),
  });
}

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

/**
 * Whether a recipe still has this file as its raw photo or source. No index, as
 * only the one-off moves of old photos ask, over a small cookbook.
 */
async function isUsed(ctx: QueryCtx, id: Id<"_storage">) {
  const recipe = await ctx.db
    .query("recipes")
    // eslint-disable-next-line @convex-dev/no-filter-in-query
    .filter((q) =>
      q.or(q.eq(q.field("imageId"), id), q.eq(q.field("imageSourceId"), id)),
    )
    .first();
  return recipe !== null;
}

/** Call before a recipe is deleted. */
export async function deleteImages(ctx: MutationCtx, recipe: Doc<"recipes">) {
  await deleteFiles(ctx, imageFiles(recipe));
  if (recipe.r2Image) await deleteObjects(ctx, keysOf(recipe.r2Image));
}

/** A photo in Convex storage. */
const storedImageValidator = v.object({
  imageId: v.id("_storage"),
  imageSourceId: v.optional(v.id("_storage")),
  imageVariants: imageVariantsValidator,
});

/**
 * Replaces the photo of a recipe and deletes the files of the old one, and the
 * `uploads` the new one was made from, unless it is made of them. Returns false
 * if the recipe is gone, or if it has a photo and `onlyIfNone` is set. Called
 * by `dishImages.attach`.
 */
export const setImage = internalMutation({
  args: {
    recipeId: v.id("recipes"),
    photo: v.union(
      storedImageValidator,
      v.object({ r2Image: r2ImageValidator }),
    ),
    uploads: v.array(v.id("_storage")),
    isAi: v.boolean(),
    isEdit: v.optional(v.boolean()),
    imageGround: v.optional(photoGroundValidator),
    copiedImage: v.optional(v.string()),
    onlyIfNone: v.optional(v.boolean()),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const {
      recipeId,
      photo,
      uploads,
      isAi,
      isEdit,
      imageGround,
      copiedImage,
    } = args;
    const recipe = await ctx.db.get("recipes", recipeId);
    if (!recipe || (args.onlyIfNone && hasPhoto(recipe))) return false;
    await deleteFiles(
      ctx,
      [...imageFiles(recipe), ...uploads],
      "imageId" in photo ? imageFiles(photo) : [],
    );
    // New keys every time, so no old one is part of the new photo.
    if (recipe.r2Image) await deleteObjects(ctx, keysOf(recipe.r2Image));
    await ctx.db.patch("recipes", recipeId, {
      imageId: undefined,
      imageSourceId: undefined,
      imageVariants: undefined,
      r2Image: undefined,
      ...photo,
      imageIsAi: isAi,
      imageIsAiEdit: isEdit,
      imageGround,
      copiedImage,
    });
    return true;
  },
});

/** Deletes files that did not become a photo, unless the recipe uses them. */
export const discardImage = internalMutation({
  args: {
    recipeId: v.id("recipes"),
    ids: v.array(v.id("_storage")),
    r2Image: v.optional(r2ImageValidator),
  },
  returns: v.null(),
  handler: async (ctx, { recipeId, ids, r2Image }) => {
    const recipe = await ctx.db.get("recipes", recipeId);
    await deleteFiles(ctx, ids, recipe ? imageFiles(recipe) : []);
    // Keys are never shared: the recipe has all of them or none.
    if (r2Image && recipe?.r2Image?.raw !== r2Image.raw) {
      await deleteObjects(ctx, keysOf(r2Image));
    }
    return null;
  },
});

/**
 * A page of the recipes whose photo is in Convex storage, for
 * `dishImages.backfill` and `dishImages.migrateToR2`.
 */
export const inStorage = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({
    found: v.array(
      v.object({
        recipeId: v.id("recipes"),
        imageId: v.id("_storage"),
        imageSourceId: v.optional(v.id("_storage")),
        imageVariants: v.optional(imageVariantsValidator),
        imageIsAi: v.optional(v.boolean()),
        imageGround: v.optional(photoGroundValidator),
      }),
    ),
    cursor: v.string(),
    isDone: v.boolean(),
  }),
  handler: async (ctx, { cursor }) => {
    const { page, continueCursor, isDone } = await ctx.db
      .query("recipes")
      .paginate({ cursor, numItems: 100 });
    return {
      found: page.flatMap((recipe) => {
        const {
          _id,
          imageId,
          imageSourceId,
          imageVariants,
          imageIsAi,
          imageGround,
        } = recipe;
        return imageId
          ? [
              {
                recipeId: _id,
                imageId,
                imageSourceId,
                imageVariants,
                imageIsAi,
                imageGround,
              },
            ]
          : [];
      }),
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
    // Another recipe with the same file still needs it for its own copy.
    const shared = await isUsed(ctx, imageId);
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

/**
 * For `dishImages.migrateToR2`: the recipe now shows the copy in R2, and its
 * files in Convex storage are deleted. Deletes the copy instead and returns
 * false if the photo changed meanwhile.
 */
export const moveImage = internalMutation({
  args: {
    recipeId: v.id("recipes"),
    imageId: v.id("_storage"),
    r2Image: r2ImageValidator,
  },
  returns: v.boolean(),
  handler: async (ctx, { recipeId, imageId, r2Image }) => {
    const recipe = await ctx.db.get("recipes", recipeId);
    if (recipe?.imageId !== imageId) {
      await deleteObjects(ctx, keysOf(r2Image));
      return false;
    }
    await ctx.db.patch("recipes", recipeId, {
      imageId: undefined,
      imageSourceId: undefined,
      imageVariants: undefined,
      r2Image,
    });
    // Another recipe with the same raw file or source still needs it for its
    // own copy. Variants are never shared.
    const shared: Id<"_storage">[] = [];
    for (const id of [imageId, recipe.imageSourceId]) {
      if (id && (await isUsed(ctx, id))) shared.push(id);
    }
    await deleteFiles(ctx, imageFiles(recipe), shared);
    return true;
  },
});

/** A page of the recipes whose photo is in R2, for `dishImages.addRecipeIds`. */
export const r2Photos = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({
    found: v.array(
      v.object({ recipeId: v.id("recipes"), r2Image: r2ImageValidator }),
    ),
    cursor: v.string(),
    isDone: v.boolean(),
  }),
  handler: async (ctx, { cursor }) => {
    const { page, continueCursor, isDone } = await ctx.db
      .query("recipes")
      .paginate({ cursor, numItems: 100 });
    return {
      found: page.flatMap(({ _id, r2Image }) =>
        r2Image ? [{ recipeId: _id, r2Image }] : [],
      ),
      cursor: continueCursor,
      isDone,
    };
  },
});

/** A page of the recipes with a generated photo, for `dishImages.addAiNotes`. */
export const aiPhotos = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({
    found: v.array(
      v.object({
        recipeId: v.id("recipes"),
        imageId: v.optional(v.id("_storage")),
        imageSourceId: v.optional(v.id("_storage")),
        imageVariants: v.optional(imageVariantsValidator),
        r2Image: v.optional(r2ImageValidator),
        imageIsAiEdit: v.optional(v.boolean()),
        imageGround: v.optional(photoGroundValidator),
      }),
    ),
    cursor: v.string(),
    isDone: v.boolean(),
  }),
  handler: async (ctx, { cursor }) => {
    const { page, continueCursor, isDone } = await ctx.db
      .query("recipes")
      .paginate({ cursor, numItems: 100 });
    return {
      found: page
        .filter((recipe) => recipe.imageIsAi)
        .map((recipe) => ({
          recipeId: recipe._id,
          imageId: recipe.imageId,
          imageSourceId: recipe.imageSourceId,
          imageVariants: recipe.imageVariants,
          r2Image: recipe.r2Image,
          imageIsAiEdit: recipe.imageIsAiEdit,
          imageGround: recipe.imageGround,
        })),
      cursor: continueCursor,
      isDone,
    };
  },
});

/** The variants of a photo, where they are kept. */
const variantsValidator = v.union(
  v.object({ stored: imageVariantsValidator }),
  v.object({ r2: r2ImageValidator.fields.variants }),
);

type Variants = Infer<typeof variantsValidator>;

const namesOf = (variants: Variants) =>
  "stored" in variants
    ? variants.stored.map(({ id }) => id as string)
    : variants.r2.map(({ key }) => key);

const variantsOf = (recipe: Doc<"recipes">, kind: Variants): Variants =>
  "stored" in kind
    ? { stored: recipe.imageVariants ?? [] }
    : { r2: recipe.r2Image?.variants ?? [] };

async function deleteVariants(ctx: MutationCtx, variants: Variants) {
  if ("stored" in variants) {
    await deleteFiles(
      ctx,
      variants.stored.map(({ id }) => id),
    );
  } else {
    await deleteObjects(
      ctx,
      variants.r2.map(({ key }) => ({ bucket: "public" as const, key })),
    );
  }
}

/**
 * For `dishImages.addAiNotes`: the recipe now shows the variants `to`, and the
 * files of `from` are deleted. Deletes those of `to` instead and returns false
 * if the photo changed meanwhile.
 */
export const swapVariants = internalMutation({
  args: {
    recipeId: v.id("recipes"),
    from: variantsValidator,
    to: variantsValidator,
  },
  returns: v.boolean(),
  handler: async (ctx, { recipeId, from, to }) => {
    const recipe = await ctx.db.get("recipes", recipeId);
    const unchanged =
      recipe &&
      namesOf(variantsOf(recipe, from)).join() === namesOf(from).join();
    if (!unchanged) {
      await deleteVariants(ctx, to);
      return false;
    }
    if ("stored" in to) {
      await ctx.db.patch("recipes", recipeId, { imageVariants: to.stored });
    } else {
      await ctx.db.patch("recipes", recipeId, {
        r2Image: { ...recipe.r2Image!, variants: to.r2 },
      });
    }
    await deleteVariants(ctx, from);
    return true;
  },
});

/**
 * Deletes variants in R2 that did not become a photo's, unless the recipe has
 * them. For those in Convex storage there is `discardImage`.
 */
export const dropVariants = internalMutation({
  args: {
    recipeId: v.id("recipes"),
    variants: r2ImageValidator.fields.variants,
  },
  returns: v.null(),
  handler: async (ctx, { recipeId, variants }) => {
    const recipe = await ctx.db.get("recipes", recipeId);
    const used = recipe?.r2Image?.variants.map(({ key }) => key) ?? [];
    // They are made and swapped together: the recipe has all or none.
    if (!variants.some(({ key }) => used.includes(key))) {
      await deleteVariants(ctx, { r2: variants });
    }
    return null;
  },
});
