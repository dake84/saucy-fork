import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  env,
  internalAction,
  internalMutation,
  internalQuery,
  type ActionCtx,
} from "./_generated/server";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  buildDishPhotoPrompt,
  MAX_INGREDIENT_AMOUNT_LENGTH,
  MAX_INGREDIENT_NAME_LENGTH,
  MAX_INGREDIENTS,
  MAX_SOURCE_IMAGE_BYTES,
  MAX_TITLE_LENGTH,
  photoGroundValidator,
  pickPhotoGround,
  type PhotoGround,
  type PhotoIngredient,
} from "./dishPhotoPrompt";
import { kitchenLimiter } from "./kitchenLimits";
import { reportError } from "./monitoring";
import { hasPhoto } from "./recipes";

const NANO_BANANA_ENDPOINT =
  "https://treg.to/call/google-ai.image-gen.gemini-3-1-flash-image";
const NANO_BANANA_MODEL = "gemini-3.1-flash-image";
const RESPONSE_FIELDS =
  "candidates(content(parts(text,inlineData)),finishReason),usageMetadata,modelVersion,responseId,promptFeedback";

type GeminiPart =
  { text: string } | { inlineData: { mimeType: string; data: string } };

interface GeminiImageResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        inlineData?: { mimeType?: string; data?: string };
      }>;
    };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

type PhotoRequest = {
  title?: string;
  ingredients: PhotoIngredient[];
  sourceImageId?: Id<"_storage">;
  ground?: PhotoGround;
  recipeId: Id<"recipes">;
  onlyIfNone?: boolean;
};

async function makePhoto(
  ctx: ActionCtx,
  {
    title,
    ingredients,
    sourceImageId,
    ground,
    recipeId,
    onlyIfNone,
  }: PhotoRequest,
) {
  const tregToken = env.TREG_TOKEN;
  if (!tregToken) {
    throw new Error("TREG_TOKEN is not set");
  }

  if (title && title.trim().length > MAX_TITLE_LENGTH) {
    throw new Error("Recipe title is too long");
  }
  if (ingredients.length === 0 || ingredients.length > MAX_INGREDIENTS) {
    throw new Error(`Expected between 1 and ${MAX_INGREDIENTS} ingredients`);
  }
  for (const item of ingredients) {
    if (
      !item.name.trim() ||
      item.name.trim().length > MAX_INGREDIENT_NAME_LENGTH
    ) {
      throw new Error("Invalid ingredient name");
    }
    if (
      item.amount &&
      item.amount.trim().length > MAX_INGREDIENT_AMOUNT_LENGTH
    ) {
      throw new Error("Invalid ingredient amount");
    }
  }

  const parts: GeminiPart[] = [];
  let usedSourcePhoto = false;

  if (sourceImageId) {
    const blob = await ctx.storage.get(sourceImageId);
    if (!blob) {
      throw new Error("Source image not found in storage");
    }
    const mimeType = blob.type || "image/jpeg";
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      throw new Error(`Unsupported source image type: ${mimeType}`);
    }
    if (blob.size > MAX_SOURCE_IMAGE_BYTES) {
      throw new Error("Source image exceeds the 6 MB limit");
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    parts.push({
      inlineData: {
        mimeType,
        data: bytesToBase64(bytes),
      },
    });
    usedSourcePhoto = true;
  }

  const seed = title?.trim() || ingredients.map((i) => i.name.trim()).join(",");
  const chosenGround = ground ?? pickPhotoGround(seed);

  const prompt = buildDishPhotoPrompt({
    title,
    ingredients,
    ground: chosenGround,
    hasUserPhoto: usedSourcePhoto,
  });
  parts.unshift({ text: prompt });

  const url = new URL(NANO_BANANA_ENDPOINT);
  url.searchParams.set("model", NANO_BANANA_MODEL);
  url.searchParams.set("fields", RESPONSE_FIELDS);

  const response = await fetch(url.toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Treg-Token": tregToken,
    },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        responseModalities: ["IMAGE"],
        imageConfig: {
          imageSize: "1K",
          aspectRatio: "1:1",
        },
      },
    }),
  });

  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    throw new Error(
      `Nano Banana image generation failed (${response.status}): ${detail}`,
    );
  }

  const payload = (await response.json()) as GeminiImageResponse;
  const imagePart = payload.candidates?.[0]?.content?.parts?.find(
    (part) => part.inlineData?.data,
  );
  const inlineData = imagePart?.inlineData;
  if (!inlineData?.data) {
    const reason =
      payload.promptFeedback?.blockReason ??
      payload.candidates?.[0]?.finishReason ??
      "no image returned";
    throw new Error(`Nano Banana returned no image (${reason})`);
  }

  const outputMime =
    inlineData.mimeType && ALLOWED_IMAGE_MIME_TYPES.has(inlineData.mimeType)
      ? inlineData.mimeType
      : "image/jpeg";
  const imageBytes = base64ToBytes(inlineData.data);
  const imageId = await ctx.storage.store(
    new Blob([imageBytes], { type: outputMime }),
  );

  // The model's picture and the cook's own photo are kept as raw files.
  await ctx.runAction(internal.dishImages.attach, {
    recipeId,
    imageId,
    ...(sourceImageId ? { sourceId: sourceImageId } : {}),
    isAi: true,
    ...(onlyIfNone ? { onlyIfNone } : {}),
  });

  return { ground: chosenGround, isAi: true, usedSourcePhoto };
}

/**
 * Generates a cohesive Saucy Fork studio product photo for a recipe using Nano Banana
 * (Gemini 3.1 Flash Image via treg).
 *
 * Accepts an ingredient list (plus optional title & backdrop ground) and an optional
 * user-uploaded photo of the cooked dish (`sourceImageId`), which the recipe
 * then keeps. When a user photo is provided, Nano Banana preserves the real dish
 * while restyling it into the unified Saucy Fork editorial studio format.
 */
export const generateProductPhoto = internalAction({
  args: {
    title: v.optional(v.string()),
    ingredients: v.array(
      v.object({
        name: v.string(),
        amount: v.optional(v.string()),
      }),
    ),
    /** Optional uploaded photo of the cooked dish to restyle into the studio look. */
    sourceImageId: v.optional(v.id("_storage")),
    /** Optional Saucy Fork studio backdrop color. Picked deterministically if omitted. */
    ground: v.optional(photoGroundValidator),
    /** The recipe that gets the photo. No photo is stored without one. */
    recipeId: v.id("recipes"),
  },
  returns: v.object({
    ground: photoGroundValidator,
    isAi: v.boolean(),
    usedSourcePhoto: v.boolean(),
  }),
  handler: async (ctx, args) => await makePhoto(ctx, args),
});

/** Longer than an action may run: after this, a claim was left behind. */
const CLAIM_MS = 15 * 60_000;
/** The most pictures one run of `generateMissing` pays for. */
const MAX_PER_RUN = 10;

/**
 * Takes a recipe for one generated photo, and one of the daily photos with it.
 * Null if it needs none or another run is at it.
 */
export const claim = internalMutation({
  args: { recipeId: v.id("recipes") },
  returns: v.union(
    v.null(),
    v.literal("limited"),
    v.object({
      title: v.string(),
      ingredients: v.array(v.object({ name: v.string(), amount: v.string() })),
    }),
  ),
  handler: async (ctx, { recipeId }) => {
    const recipe = await ctx.db.get("recipes", recipeId);
    if (!recipe || hasPhoto(recipe)) return null;
    if (Date.now() - (recipe.photoClaimedAt ?? 0) < CLAIM_MS) return null;
    const ingredients = recipe.ingredients
      .map(({ name, amount }) => ({
        name: name.trim().slice(0, MAX_INGREDIENT_NAME_LENGTH),
        amount: amount.trim().slice(0, MAX_INGREDIENT_AMOUNT_LENGTH),
      }))
      .filter(({ name }) => name)
      .slice(0, MAX_INGREDIENTS);
    if (ingredients.length === 0) return null;
    const use = await kitchenLimiter.limit(ctx, "productPhoto");
    if (!use.ok) return "limited";
    await ctx.db.patch("recipes", recipeId, { photoClaimedAt: Date.now() });
    const title = recipe.title.trim().slice(0, MAX_TITLE_LENGTH);
    return { title, ingredients };
  },
});

export const release = internalMutation({
  args: { recipeId: v.id("recipes"), failed: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { recipeId, failed }) => {
    if (await ctx.db.get("recipes", recipeId)) {
      await ctx.db.patch("recipes", recipeId, {
        photoClaimedAt: undefined,
        ...(failed ? { photoFailedAt: Date.now() } : {}),
      });
    }
    return null;
  },
});

type Claim =
  { title: string; ingredients: PhotoIngredient[] } | "limited" | null;

/** A dish without a photo; `failedAt` is 0 if generating one never failed. */
type Missing = { recipeId: Id<"recipes">; failedAt: number };

type Outcome = "generated" | "skipped" | "limited" | "failed";

/** Never throws: a missing photo is no reason for anything else to fail. */
async function generateFor(
  ctx: ActionCtx,
  recipeId: Id<"recipes">,
): Promise<Outcome> {
  if (!env.TREG_TOKEN) return "skipped";
  const claimed: Claim = await ctx.runMutation(internal.dishPhoto.claim, {
    recipeId,
  });
  if (claimed === null) return "skipped";
  if (claimed === "limited") return "limited";
  let failed = false;
  try {
    await makePhoto(ctx, { ...claimed, recipeId, onlyIfNone: true });
    return "generated";
  } catch (error) {
    failed = true;
    console.error(`Photo of recipe ${recipeId} failed`, error);
    await reportError(error, "dishPhoto:generate");
    return "failed";
  } finally {
    await ctx.runMutation(internal.dishPhoto.release, {
      recipeId,
      failed,
    });
  }
}

/** Scheduled when a new dish is saved, see `recipes.requestPhoto`. */
export const generateForRecipe = internalAction({
  args: { recipeId: v.id("recipes") },
  returns: v.null(),
  handler: async (ctx, { recipeId }) => {
    await generateFor(ctx, recipeId);
    return null;
  },
});

/**
 * A page of the dishes without a photo. A variant shows the photo of its
 * original, so it only counts if that one is gone or not public.
 */
export const withoutPhoto = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({
    found: v.array(
      v.object({ recipeId: v.id("recipes"), failedAt: v.number() }),
    ),
    cursor: v.string(),
    isDone: v.boolean(),
  }),
  handler: async (ctx, { cursor }) => {
    const { page, continueCursor, isDone } = await ctx.db
      .query("recipes")
      .withIndex("by_visibility", (q) => q.eq("visibility", "public"))
      .paginate({ cursor, numItems: 100 });
    const found: Missing[] = [];
    for (const recipe of page) {
      if (hasPhoto(recipe)) continue;
      const original =
        recipe.parentId && (await ctx.db.get("recipes", recipe.parentId));
      if (original && original.visibility === "public") continue;
      found.push({
        recipeId: recipe._id,
        failedAt: recipe.photoFailedAt ?? 0,
      });
    }
    return { found, cursor: continueCursor, isDone };
  },
});

/**
 * Generates a photo for the dishes saved without one, at most 10 per run, and
 * within the daily limit. Costs money. Safe to run again: what failed before
 * comes last. By hand:
 * `npx convex run dishPhoto:generateMissing '{"dryRun":true}'` only counts,
 * `npx convex run dishPhoto:generateMissing` generates.
 */
export const generateMissing = internalAction({
  args: { dryRun: v.optional(v.boolean()), limit: v.optional(v.number()) },
  returns: v.object({
    /** Dishes without a photo before this run. */
    missing: v.number(),
    generated: v.number(),
    failed: v.number(),
  }),
  handler: async (ctx, { dryRun, limit = MAX_PER_RUN }) => {
    const missing: Missing[] = [];
    let cursor: string | null = null;
    for (;;) {
      const page: {
        found: Missing[];
        cursor: string;
        isDone: boolean;
      } = await ctx.runQuery(internal.dishPhoto.withoutPhoto, { cursor });
      missing.push(...page.found);
      if (page.isDone) break;
      cursor = page.cursor;
    }
    const most = Math.min(Math.max(Math.floor(limit), 0), MAX_PER_RUN);
    let generated = 0;
    let failed = 0;
    missing.sort((a, b) => a.failedAt - b.failedAt);
    for (const { recipeId } of dryRun ? [] : missing) {
      if (generated + failed >= most) break;
      const outcome = await generateFor(ctx, recipeId);
      if (outcome === "limited") break;
      if (outcome === "generated") generated++;
      if (outcome === "failed") failed++;
    }
    return { missing: missing.length, generated, failed };
  },
});
