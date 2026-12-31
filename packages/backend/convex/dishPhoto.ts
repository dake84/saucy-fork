import { v } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalAction } from "./_generated/server";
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
} from "./dishPhotoPrompt";

const NANO_BANANA_ENDPOINT =
  "https://treg.to/call/google-ai.image-gen.gemini-3-1-flash-image";
const NANO_BANANA_MODEL = "gemini-3.1-flash-image";
const RESPONSE_FIELDS =
  "candidates(content(parts(text,inlineData)),finishReason),usageMetadata,modelVersion,responseId,promptFeedback";

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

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

/**
 * Generates a cohesive Saucy Fork studio product photo for a recipe using Nano Banana
 * (Gemini 3.1 Flash Image via treg).
 *
 * Accepts an ingredient list (plus optional title & backdrop ground) and an optional
 * user-uploaded photo of the cooked dish (`sourceImageId`). When a user photo is
 * provided, Nano Banana preserves the real dish while restyling it into the unified
 * Saucy Fork editorial studio format.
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
    /** Optional recipe to attach the generated photo to immediately. */
    recipeId: v.optional(v.id("recipes")),
  },
  returns: v.object({
    imageId: v.id("_storage"),
    url: v.union(v.string(), v.null()),
    ground: photoGroundValidator,
    isAi: v.boolean(),
    usedSourcePhoto: v.boolean(),
  }),
  handler: async (
    ctx,
    { title, ingredients, sourceImageId, ground, recipeId },
  ) => {
    const tregToken = env.TREG_TOKEN;
    if (!tregToken) {
      throw new Error("TREG_TOKEN is not set");
    }

    if (title && title.trim().length > MAX_TITLE_LENGTH) {
      throw new Error("Recipe title is too long");
    }
    if (ingredients.length === 0 || ingredients.length > MAX_INGREDIENTS) {
      throw new Error(
        `Expected between 1 and ${MAX_INGREDIENTS} ingredients`,
      );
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

    const seed =
      title?.trim() || ingredients.map((i) => i.name.trim()).join(",");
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

    if (recipeId) {
      await ctx.runMutation(internal.recipes.setImage, {
        recipeId,
        imageId,
        isAi: true,
      });
    }

    return {
      imageId,
      url: await ctx.storage.getUrl(imageId),
      ground: chosenGround,
      isAi: true,
      usedSourcePhoto,
    };
  },
});
