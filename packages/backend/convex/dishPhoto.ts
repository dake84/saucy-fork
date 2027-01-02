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

const GPT_IMAGE_ENDPOINT = "https://treg.to/call/reapi.image-gen.gpt-image-2-5";
const GPT_IMAGE_TASK_ENDPOINT = "https://treg.to/call/reapi.tasks.get";
const GPT_IMAGE_MODEL = "gpt-image-2.5-flare-official";
const POLL_MS = 5_000;
/** For one request, so that a hanging one leaves time to ask again. */
const REQUEST_TIMEOUT_MS = 30_000;
/** For the whole picture. Well within the 10 minutes an action may run. */
const GPT_IMAGE_TIMEOUT_MS = 180_000;
/** The public copy of a cook's photo is gone after this at the latest. */
const COPY_MS = 10 * 60_000;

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

/** A request and the reading of its answer, given up on at `deadline`. */
async function fetchBefore<T>(
  deadline: number,
  url: string,
  init: RequestInit,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  const limit = Math.min(deadline - Date.now(), REQUEST_TIMEOUT_MS);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("GPT Image timed out")),
      Math.max(limit, 0),
    );
  });
  try {
    return await Promise.race([fetch(url, init).then(read), late]);
  } finally {
    clearTimeout(timer);
  }
}

interface ImageTask {
  id?: string;
  status?: string;
  output?: { image_urls?: string[] };
}

/** Asks for the task until it is done and returns the address of the picture. */
async function waitForImage(id: string, token: string, deadline: number) {
  const url = new URL(GPT_IMAGE_TASK_ENDPOINT);
  url.searchParams.set("id", id);
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    // The picture is paid for, so a passing problem does not give it up.
    const answer = await fetchBefore(
      deadline,
      url.toString(),
      { headers: { "X-Treg-Token": token } },
      async (response) => ({
        status: response.status,
        task: response.ok ? ((await response.json()) as ImageTask) : null,
      }),
    ).catch(() => null);
    if (!answer || answer.status === 429 || answer.status >= 500) continue;
    if (!answer.task) {
      throw new Error(`GPT Image status failed (${answer.status})`);
    }
    if (answer.task.status === "failed") {
      throw new Error("GPT Image generation failed");
    }
    if (answer.task.status === "completed") {
      const image = answer.task.output?.image_urls?.[0];
      if (!image) throw new Error("GPT Image returned no image");
      return image;
    }
  }
  throw new Error("GPT Image timed out");
}

/**
 * Makes the picture with GPT Image. It only takes the cook's photo as a public
 * address, so it gets that of a copy without metadata, deleted afterwards.
 */
async function generateWithGptImage(
  ctx: ActionCtx,
  token: string,
  prompt: string,
  sourceId: Id<"_storage"> | undefined,
): Promise<Blob> {
  let copyId: Id<"_storage"> | undefined;
  try {
    let imageUrls: string[] | undefined;
    if (sourceId) {
      copyId = await ctx.runAction(internal.dishImages.providerCopy, {
        sourceId,
      });
      // Should this action be killed, or the delete below fail.
      await ctx.scheduler.runAfter(COPY_MS, internal.dishPhoto.dropCopy, {
        copyId,
      });
      const url = await ctx.storage.getUrl(copyId);
      if (!url) throw new Error("Source image not found in storage");
      imageUrls = [url];
    }
    const deadline = Date.now() + GPT_IMAGE_TIMEOUT_MS;

    const id = await fetchBefore(
      deadline,
      GPT_IMAGE_ENDPOINT,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Treg-Token": token,
        },
        body: JSON.stringify({
          model: GPT_IMAGE_MODEL,
          prompt,
          size: "1024x1024",
          quality: "medium",
          background: "transparent",
          n: 1,
          ...(imageUrls ? { image_urls: imageUrls } : {}),
        }),
      },
      async (response) => {
        if (!response.ok) {
          const detail = (await response.text().catch(() => "")).slice(0, 300);
          throw new Error(
            `GPT Image generation failed (${response.status}): ${detail}`,
          );
        }
        const task = (await response.json()) as ImageTask;
        if (!task.id) throw new Error("GPT Image started no task");
        return task.id;
      },
    );

    const imageUrl = await waitForImage(id, token, deadline);
    // At once, because the provider's address expires.
    return await fetchBefore(deadline, imageUrl, {}, async (response) => {
      if (!response.ok) {
        throw new Error(`GPT Image download failed (${response.status})`);
      }
      const type = response.headers.get("Content-Type") ?? "";
      return new Blob([await response.arrayBuffer()], {
        type: ALLOWED_IMAGE_MIME_TYPES.has(type) ? type : "image/png",
      });
    });
  } finally {
    if (copyId) {
      // A paid picture is not lost over this, but the copy must not go unnoticed.
      await ctx.storage.delete(copyId).catch(async (error) => {
        console.error(error);
        await reportError(error, "dishPhoto:deleteCopy");
      });
    }
  }
}

/** The fallback for premium cooks, with the cook's photo sent along. */
async function generateWithNanoBanana(
  token: string,
  prompt: string,
  source: Blob | null,
): Promise<Blob> {
  const parts: GeminiPart[] = [{ text: prompt }];
  if (source) {
    const bytes = new Uint8Array(await source.arrayBuffer());
    parts.push({
      inlineData: { mimeType: source.type, data: bytesToBase64(bytes) },
    });
  }

  const url = new URL(NANO_BANANA_ENDPOINT);
  url.searchParams.set("model", NANO_BANANA_MODEL);
  url.searchParams.set("fields", RESPONSE_FIELDS);

  const response = await fetch(url.toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Treg-Token": token,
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
  return new Blob([imageBytes], { type: outputMime });
}

type PhotoRequest = {
  title?: string;
  ingredients: PhotoIngredient[];
  sourceImageId?: Id<"_storage">;
  ground?: PhotoGround;
  recipeId: Id<"recipes">;
  onlyIfNone?: boolean;
  /** Whether GPT Image may be replaced by Nano Banana if it fails. */
  premium?: boolean;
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
    premium,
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

  let source: Blob | null = null;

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
    source = new Blob([await blob.arrayBuffer()], { type: mimeType });
  }
  const usedSourcePhoto = source !== null;

  const seed = title?.trim() || ingredients.map((i) => i.name.trim()).join(",");
  const chosenGround = ground ?? pickPhotoGround(seed);

  const cutoutPrompt = buildDishPhotoPrompt({
    title,
    ingredients,
    ground: chosenGround,
    hasUserPhoto: usedSourcePhoto,
    transparent: true,
  });
  let image: Blob;
  let needsBackdrop = true;
  try {
    image = await generateWithGptImage(
      ctx,
      tregToken,
      cutoutPrompt,
      sourceImageId,
    );
  } catch (error) {
    if (!premium) throw error;
    console.error(error);
    await reportError(error, "dishPhoto:gptImage");
    needsBackdrop = false;
    const fallbackPrompt = buildDishPhotoPrompt({
      title,
      ingredients,
      ground: chosenGround,
      hasUserPhoto: usedSourcePhoto,
      transparent: false,
    });
    image = await generateWithNanoBanana(tregToken, fallbackPrompt, source);
  }

  const imageId = await ctx.storage.store(image);

  // The model's picture and the cook's own photo are kept as raw files.
  await ctx.runAction(internal.dishImages.attach, {
    recipeId,
    imageId,
    ...(sourceImageId ? { sourceId: sourceImageId } : {}),
    isAi: true,
    ...(needsBackdrop ? { ground: chosenGround } : {}),
    ...(onlyIfNone ? { onlyIfNone } : {}),
  });

  return { ground: chosenGround, isAi: true, usedSourcePhoto };
}

export const dropCopy = internalMutation({
  args: { copyId: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, { copyId }) => {
    if (await ctx.db.system.get("_storage", copyId)) {
      await ctx.storage.delete(copyId);
    }
    return null;
  },
});

/**
 * Generates a cohesive Saucy Fork studio product photo for a recipe using GPT Image
 * 2.5 Flare (via treg). If that fails, premium cooks get one from Nano Banana
 * (Gemini 3.1 Flash Image).
 *
 * Accepts an ingredient list (plus optional title & backdrop ground) and an optional
 * user-uploaded photo of the cooked dish (`sourceImageId`), which the recipe
 * then keeps. When a user photo is provided, the model preserves the real dish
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
    /** Whether the signed-in cook is a premium one. Decided by the server. */
    premium: v.optional(v.boolean()),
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
 * `generateMissing` starts no picture later than this, so that the last one is
 * done within the 10 minutes an action may run.
 */
const LAST_START_MS = 5 * 60_000;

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
  premium = false,
): Promise<Outcome> {
  if (!env.TREG_TOKEN) return "skipped";
  const claimed: Claim = await ctx.runMutation(internal.dishPhoto.claim, {
    recipeId,
  });
  if (claimed === null) return "skipped";
  if (claimed === "limited") return "limited";
  let failed = false;
  try {
    await makePhoto(ctx, {
      ...claimed,
      recipeId,
      onlyIfNone: true,
      premium,
    });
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
  args: {
    recipeId: v.id("recipes"),
    /** Whether the cook who saved the dish is a premium one. */
    premium: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, { recipeId, premium }) => {
    await generateFor(ctx, recipeId, premium);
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
 * within the daily limit. A run that takes long makes fewer. Nobody is signed
 * in, so there is no Nano Banana fallback. Costs money. Safe to run again:
 * what failed before comes last. By hand:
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
    const startedAt = Date.now();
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
      if (Date.now() - startedAt > LAST_START_MS) break;
      const outcome = await generateFor(ctx, recipeId);
      if (outcome === "limited") break;
      if (outcome === "generated") generated++;
      if (outcome === "failed") failed++;
    }
    return { missing: missing.length, generated, failed };
  },
});
