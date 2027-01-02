import { defineSchema, defineTable } from "convex/server";
import { v, type GenericValidator } from "convex/values";
import { photoGroundValidator } from "./dishPhotoPrompt";
import type { LiveField } from "./liveMerge";

export const ingredientCategoryValidator = v.union(
  v.literal("protein"),
  v.literal("vegetable"),
  v.literal("fruit"),
  v.literal("carb"),
  v.literal("dairy"),
  v.literal("sauce"),
  v.literal("spice"),
  v.literal("oil"),
  v.literal("herb"),
  v.literal("nut_seed"),
  v.literal("sweet"),
  v.literal("other"),
);

export const ingredientRoleValidator = v.union(
  v.literal("main"),
  v.literal("aromatic"),
  v.literal("sauce"),
  v.literal("topping"),
  v.literal("side"),
);

export const storedIngredientValidator = v.object({
  name: v.string(),
  amount: v.string(),
  ingredientId: v.optional(v.id("ingredients")),
});

export const recipeFields = {
  title: v.string(),
  servings: v.number(),
  ingredients: v.array(v.object({ name: v.string(), amount: v.string() })),
  steps: v.array(
    v.object({
      text: v.string(),
      /** Names of the ingredients this step needs. */
      uses: v.array(v.string()),
      timer: v.optional(v.object({ label: v.string(), minutes: v.number() })),
    }),
  ),
};

/** Localized text of a recipe for a BCP-47 language code (e.g. "en", "fr"). */
export const recipeTranslationValidator = v.object({
  title: v.string(),
  ingredients: v.array(v.object({ name: v.string(), amount: v.string() })),
  steps: recipeFields.steps,
});

/** The files the pages show of a photo: WebP, no metadata but an AI note. */
export const imageVariantsValidator = v.array(
  v.object({ id: v.id("_storage"), width: v.number() }),
);

/** A photo in R2: keys of the objects. Takes the place of the storage ids. */
export const r2ImageValidator = v.object({
  /** In the private bucket. Never delivered. */
  raw: v.string(),
  /** The cook's own photo, private too. */
  source: v.optional(v.string()),
  /** In the public bucket, narrowest first. */
  variants: v.array(v.object({ key: v.string(), width: v.number() })),
});

export const transcriptFields = {
  /** When it was said, in milliseconds. Unique within a session. */
  at: v.number(),
  role: v.union(v.literal("user"), v.literal("assistant")),
  text: v.string(),
  /** What the app did with it. */
  outcome: v.union(
    v.literal("command"),
    v.literal("question"),
    v.literal("ignored"),
    v.literal("answer"),
  ),
};

export const talkFields = {
  role: v.union(v.literal("user"), v.literal("assistant")),
  text: v.string(),
};

export const householdFields = {
  /** Who eats, when and what they like, in the cook's own words. */
  about: v.string(),
  /** What Claude read in it, for the switches of the app. */
  reading: v.object({
    portions: v.union(v.number(), v.null()),
    /** Weekdays, 0 is Sunday. */
    cookingDays: v.array(v.number()),
    vegetarian: v.boolean(),
    points: v.array(v.string()),
  }),
  /** Shows the cook's display name on every published dish. */
  showName: v.boolean(),
};

/** What an account wrote when its IP address was stored. */
export const writeKindValidator = v.union(
  v.literal("account"),
  v.literal("rating"),
  v.literal("comment"),
  v.literal("cooking"),
  v.literal("recipe"),
  v.literal("household"),
  v.literal("photo"),
  /** The counters of voice and AI requests. */
  v.literal("usage"),
);

/** What devices share of the owner's running cooking, see liveCooking.ts. */
export const liveSessionFields = {
  id: v.string(),
  phase: v.union(
    v.literal("ingredients"),
    v.literal("cooking"),
    v.literal("closing"),
    v.literal("saved"),
  ),
  step: v.number(),
  recipeId: v.union(v.string(), v.null()),
  sourceUrl: v.optional(v.string()),
  language: v.optional(v.string()),
  original: v.object(recipeFields),
  recipe: v.object(recipeFields),
  changes: v.number(),
  marked: v.array(v.number()),
  proposal: v.union(
    v.null(),
    v.object({
      summary: v.string(),
      ingredients: v.array(
        v.object({ name: v.string(), amount: v.union(v.string(), v.null()) }),
      ),
      steps: v.array(
        v.object({
          index: v.number(),
          text: v.optional(v.string()),
          uses: v.optional(v.array(v.string())),
          timer: v.optional(
            v.union(
              v.null(),
              v.object({ label: v.string(), minutes: v.number() }),
            ),
          ),
        }),
      ),
    }),
  ),
  timers: v.array(
    v.object({ id: v.string(), label: v.string(), endsAt: v.number() }),
  ),
  notes: v.array(v.string()),
  draft: v.union(v.object(recipeFields), v.null()),
} satisfies Record<"id" | "timers" | LiveField, GenericValidator>;

export default defineSchema({
  /** Canonical ingredient entities in the cookbook's ingredient database. */
  ingredients: defineTable({
    name: v.string(),
    /** Normalized lowercase key for deduplication and lookup. */
    key: v.string(),
    category: ingredientCategoryValidator,
    /** Pantry staple (oil, spice, sauce, dry good) vs. fresh ingredient. */
    pantry: v.boolean(),
    aliases: v.optional(v.array(v.string())),
    /** Localized display names keyed by BCP-47 language code (e.g. "de", "en", "fr"). */
    names: v.optional(v.record(v.string(), v.string())),
  })
    .index("by_key", ["key"])
    .index("by_category", ["category"]),

  recipes: defineTable({
    ...recipeFields,
    ingredients: v.array(storedIngredientValidator),
    owner: v.string(),
    tags: v.array(v.string()),
    visibility: v.union(v.literal("draft"), v.literal("public")),
    /** The page a recipe was inspired by. Public, like the recipe. */
    sourceUrl: v.optional(v.string()),
    /** Estimated for a dish the app suggested. */
    minutes: v.optional(v.number()),
    /** BCP-47 language code of the primary recipe text (e.g. "de", "en"). */
    language: v.optional(v.string()),
    /** Additional languages keyed by BCP-47 code (e.g. "en", "fr", "es"). */
    translations: v.optional(v.record(v.string(), recipeTranslationValidator)),
    /**
     * The `REVISION` of `translate.ts` that wrote the translations. 0 while a
     * version waits to take over the new words of its original.
     */
    translationRevision: v.optional(v.number()),
    /** When translating last failed, so that others are tried first. */
    translationFailedAt: v.optional(v.number()),
    /** The original this one is a version of. Never a version itself. */
    parentId: v.optional(v.id("recipes")),
    /** The photo as it was uploaded or generated. Never delivered. */
    imageId: v.optional(v.id("_storage")),
    /** Made from `imageId`, narrowest first. */
    imageVariants: v.optional(imageVariantsValidator),
    /** The cook's own photo a generated one was made from. Never delivered. */
    imageSourceId: v.optional(v.id("_storage")),
    /** Set instead of the three fields above once the photo is in R2. */
    r2Image: v.optional(r2ImageValidator),
    /** The picture is generated. Every page that shows it must say so. */
    imageIsAi: v.optional(v.boolean()),
    /** AI made it from a photo of the cook that is not here. See recipeCopy.ts. */
    imageIsAiEdit: v.optional(v.boolean()),
    /**
     * Studio backdrop color rendered on the server around a transparent AI
     * cutout. Kept so variants can be re-rendered from the raw cutout later.
     */
    imageGround: v.optional(photoGroundValidator),
    /** The id of the recipe in the deployment it was first written in. */
    copiedFrom: v.optional(v.string()),
    /** Names the source's file the photo was copied from. Gone with a new one. */
    copiedImage: v.optional(v.string()),
    /** Set while a photo is generated, so that only one is paid for. */
    photoClaimedAt: v.optional(v.number()),
    /** When generating a photo last failed, so that others are tried first. */
    photoFailedAt: v.optional(v.number()),
    /** Totals over the `ratings` of this version, kept by `reviews.rate`. */
    ratings: v.optional(v.object({ count: v.number(), sum: v.number() })),
  })
    // Sorted by creation, which the index below is not.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_visibility", ["visibility"])
    .index("by_visibility_and_parent", ["visibility", "parentId"])
    .index("by_owner_and_title", ["owner", "title"])
    .index("by_copiedFrom", ["copiedFrom"]),

  /** What a recipe tag is called in German. The tag itself is English. */
  tagNames: defineTable({ tag: v.string(), de: v.string() }).index("by_tag", [
    "tag",
  ]),

  /** Join table linking recipes to canonical ingredient entities. */
  recipeIngredients: defineTable({
    recipeId: v.id("recipes"),
    ingredientId: v.id("ingredients"),
    amount: v.string(),
    role: v.optional(ingredientRoleValidator),
    optional: v.optional(v.boolean()),
  })
    .index("by_recipe", ["recipeId"])
    .index("by_ingredient", ["ingredientId"]),

  /** One entry per finished cooking. Always private. */
  cookings: defineTable({
    owner: v.string(),
    /** Set by the app, so a repeated request is not stored twice. */
    sessionId: v.string(),
    recipeId: v.id("recipes"),
    /** What this cooking created, so that saving it again replaces it. */
    versionId: v.optional(v.id("recipes")),
    noteIds: v.optional(v.array(v.id("notes"))),
    draftId: v.optional(v.id("recipes")),
  })
    .index("by_owner_and_session", ["owner", "sessionId"])
    // Sorted by time, which the index above is not.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_owner", ["owner"])
    .index("by_recipe", ["recipeId"]),

  /**
   * The cooking that is on the stove, so that a second device can go on with
   * it. One per cook, always private, deleted a day after its last change.
   */
  liveCookings: defineTable({
    owner: v.string(),
    session: v.object(liveSessionFields),
    updatedAt: v.number(),
  }).index("by_owner", ["owner"]),

  /** What to do differently next time. Always private. */
  notes: defineTable({
    owner: v.string(),
    recipeId: v.id("recipes"),
    text: v.string(),
  }).index("by_recipe", ["recipeId"]),

  /** How a version came about: wishes and answers. Always private. */
  talks: defineTable({
    owner: v.string(),
    recipeId: v.id("recipes"),
    lines: v.array(v.object(talkFields)),
  }).index("by_recipe", ["recipeId"]),

  /** Who eats and when there is cooking. One per cook, always private. */
  households: defineTable({
    owner: v.string(),
    ...householdFields,
  }).index("by_owner", ["owner"]),

  /** What was said while cooking. Always private, deleted after 30 days. */
  transcripts: defineTable({
    ...transcriptFields,
    owner: v.string(),
    sessionId: v.string(),
  }).index("by_owner_and_session_and_at", ["owner", "sessionId", "at"]),

  /** One per visitor and version. The author is a WorkOS user id. */
  ratings: defineTable({
    recipeId: v.id("recipes"),
    author: v.string(),
    stars: v.number(),
  })
    .index("by_recipe_and_author", ["recipeId", "author"])
    .index("by_author", ["author"]),

  /** One per visitor account. The user id is WorkOS's. */
  profiles: defineTable({
    userId: v.string(),
    name: v.string(),
    language: v.optional(v.string()),
    /** WorkOS was asked to delete the account, the outcome is not known. */
    deleting: v.optional(v.boolean()),
    /** Set for a short while after the account was deleted. */
    deleted: v.optional(v.boolean()),
  }).index("by_user", ["userId"]),

  /**
   * Public, except for the author. Shown with the author's current display
   * name; `name` is what stands there without a profile.
   */
  comments: defineTable({
    recipeId: v.id("recipes"),
    author: v.string(),
    name: v.string(),
    text: v.string(),
  })
    .index("by_recipe", ["recipeId"])
    .index("by_author", ["author"]),

  /**
   * Where writes came from, see writeAddresses.ts. Never public, deleted after
   * 30 days and with the account. The time is `_creationTime`.
   */
  writeAddresses: defineTable({
    userId: v.string(),
    kind: writeKindValidator,
    ip: v.string(),
  }).index("by_user", ["userId"]),
});
