/**
 * Copies published recipes from one deployment into another, for
 * `copyRecipes.mjs`. `list` reads at the source; `compare` and `save` work at
 * the target. Nothing is deleted.
 */
import { v, type Infer } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type QueryCtx,
} from "./_generated/server";
import { syncRecipeIngredients, upsertIngredient } from "./ingredients";
import { sameRecipe } from "./cooking";
import { publicUrl } from "./photoStore";
import { OWNER, hasPhoto } from "./recipes";
import { ingredientCategoryValidator, ingredientRoleValidator } from "./schema";
import { requestTranslation, untranslated } from "./translate";

const PAGE_SIZE = 20;
const MAX_LINKS = 120;
const MAX_VERSIONS = 100;

/*
 * What a copy takes along is written out here, field by field, and not taken
 * from the schema: a field added there stays behind until it is added here too.
 */
const linesValidator = v.array(
  v.object({ name: v.string(), amount: v.string() }),
);
const stepsValidator = v.array(
  v.object({
    text: v.string(),
    uses: v.array(v.string()),
    timer: v.optional(v.object({ label: v.string(), minutes: v.number() })),
  }),
);
const textFields = {
  title: v.string(),
  steps: stepsValidator,
};
const contentFields = {
  ...textFields,
  servings: v.number(),
  ingredients: v.array(
    v.object({
      name: v.string(),
      amount: v.string(),
      /** The entry of the ingredient database this line is linked to. */
      entity: v.optional(
        v.object({
          name: v.string(),
          category: ingredientCategoryValidator,
          pantry: v.boolean(),
          aliases: v.optional(v.array(v.string())),
          names: v.optional(v.record(v.string(), v.string())),
        }),
      ),
      role: v.optional(ingredientRoleValidator),
      optional: v.optional(v.boolean()),
    }),
  ),
  tags: v.array(v.string()),
  minutes: v.optional(v.number()),
  sourceUrl: v.optional(v.string()),
  language: v.optional(v.string()),
  translations: v.optional(
    v.record(
      v.string(),
      v.object({ ...textFields, ingredients: linesValidator }),
    ),
  ),
};
const photoFields = {
  /** Names the file at the source, so that a new photo is noticed. */
  id: v.string(),
  isAi: v.boolean(),
  /** AI made it from a photo of the cook, which stays at the source. */
  isEdit: v.boolean(),
};
const recipeFields = {
  /** The id of the recipe in the deployment it was first written in. */
  origin: v.string(),
  /** The `origin` of the dish this is a version of. */
  parentOrigin: v.optional(v.string()),
  ...contentFields,
};

const copyValidator = v.object({
  ...recipeFields,
  photo: v.optional(v.object(photoFields)),
});

type Copy = Infer<typeof copyValidator>;
type Content = Omit<Copy, "origin" | "parentOrigin" | "photo">;

const originOf = (recipe: Doc<"recipes">) => recipe.copiedFrom ?? recipe._id;

const linesOf = (lines: { name: string; amount: string }[]) =>
  lines.map(({ name, amount }) => ({ name, amount }));

const stepsOf = (steps: Content["steps"]) =>
  steps.map(({ text, uses, timer }) => ({
    text,
    uses,
    ...(timer ? { timer: { label: timer.label, minutes: timer.minutes } } : {}),
  }));

async function linksOf(ctx: QueryCtx, recipeId: Id<"recipes">) {
  return await ctx.db
    .query("recipeIngredients")
    .withIndex("by_recipe", (q) => q.eq("recipeId", recipeId))
    .take(MAX_LINKS);
}

async function contentOf(
  ctx: QueryCtx,
  recipe: Doc<"recipes">,
): Promise<Content> {
  const links = await linksOf(ctx, recipe._id);
  const ingredients: Content["ingredients"] = [];
  for (const { name, amount, ingredientId } of recipe.ingredients) {
    const entity =
      ingredientId && (await ctx.db.get("ingredients", ingredientId));
    if (!entity) {
      ingredients.push({ name, amount });
      continue;
    }
    // One link per line, also if two lines name the same ingredient.
    const at = links.findIndex((link) => link.ingredientId === ingredientId);
    const link = at < 0 ? undefined : links.splice(at, 1)[0];
    ingredients.push({
      name,
      amount,
      entity: {
        name: entity.name,
        category: entity.category,
        pantry: entity.pantry,
        aliases: entity.aliases?.length ? entity.aliases : undefined,
        names: entity.names,
      },
      role: link?.role,
      optional: link?.optional,
    });
  }
  return {
    title: recipe.title,
    servings: recipe.servings,
    ingredients,
    steps: stepsOf(recipe.steps),
    tags: recipe.tags,
    minutes: recipe.minutes,
    sourceUrl: recipe.sourceUrl,
    language: recipe.language,
    translations:
      recipe.translations &&
      Object.fromEntries(
        Object.entries(recipe.translations).map(([code, text]) => [
          code,
          {
            title: text.title,
            ingredients: linesOf(text.ingredients),
            steps: stepsOf(text.steps),
          },
        ]),
      ),
  };
}

/**
 * The dish a published recipe is a version of. An unpublished original stays
 * behind, so the oldest published version takes its place.
 */
async function parentOriginOf(ctx: QueryCtx, recipe: Doc<"recipes">) {
  const { parentId } = recipe;
  if (!parentId) return undefined;
  const parent = await ctx.db.get("recipes", parentId);
  if (parent?.visibility === "public") return originOf(parent);
  const oldest = await ctx.db
    .query("recipes")
    .withIndex("by_visibility_and_parent", (q) =>
      q.eq("visibility", "public").eq("parentId", parentId),
    )
    .first();
  return oldest && oldest._id !== recipe._id ? originOf(oldest) : undefined;
}

/** The widest published file of the photo. The raw one is never read. */
async function photoOf(ctx: QueryCtx, recipe: Doc<"recipes">) {
  const stored = recipe.imageVariants?.at(-1);
  const inR2 = recipe.r2Image?.variants.at(-1);
  const id: string | undefined = stored?.id ?? inR2?.key;
  const url = stored
    ? await ctx.storage.getUrl(stored.id)
    : inR2 && publicUrl(inR2.key);
  if (!id || !url) return undefined;
  const isAi = recipe.imageIsAi ?? false;
  const fromOwnPhoto =
    recipe.imageSourceId !== undefined ||
    recipe.r2Image?.source !== undefined ||
    recipe.imageIsAiEdit === true;
  return { id, url, isAi, isEdit: isAi && fromOwnPhoto };
}

/** A page of the published recipes, oldest first. */
export const list = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({
    recipes: v.array(
      v.object({
        ...recipeFields,
        photo: v.optional(v.object({ ...photoFields, url: v.string() })),
      }),
    ),
    cursor: v.string(),
    isDone: v.boolean(),
  }),
  handler: async (ctx, { cursor }) => {
    const { page, continueCursor, isDone } = await ctx.db
      .query("recipes")
      .withIndex("by_visibility", (q) => q.eq("visibility", "public"))
      .paginate({ cursor, numItems: PAGE_SIZE });
    const recipes = [];
    for (const recipe of page) {
      recipes.push({
        origin: originOf(recipe),
        parentOrigin: await parentOriginOf(ctx, recipe),
        ...(await contentOf(ctx, recipe)),
        photo: await photoOf(ctx, recipe),
      });
    }
    return { recipes, cursor: continueCursor, isDone };
  },
});

/** The recipe with this origin: a copy of it, or the recipe itself. */
async function findByOrigin(ctx: QueryCtx, origin: string) {
  const copy = await ctx.db
    .query("recipes")
    .withIndex("by_copiedFrom", (q) => q.eq("copiedFrom", origin))
    .first();
  if (copy) return copy;
  const id = ctx.db.normalizeId("recipes", origin);
  return id && (await ctx.db.get("recipes", id));
}

/** Equal as stored: a field that is undefined is a field that is not there. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  const [left, right] = [a, b] as Record<string, unknown>[];
  return Object.keys({ ...left, ...right }).every((key) =>
    same(left[key], right[key]),
  );
}

const actionValidator = v.union(
  v.literal("create"),
  v.literal("update"),
  v.literal("unchanged"),
);
/** What happens to the photo, if anything. */
const photoActionValidator = v.union(
  v.literal("add"),
  v.literal("replace"),
  v.null(),
);

/** What copying this recipe here would do. */
async function plan(ctx: QueryCtx, copy: Copy) {
  const { origin, parentOrigin, photo, ...content } = copy;
  const existing = await findByOrigin(ctx, origin);

  const found = parentOrigin
    ? await findByOrigin(ctx, parentOrigin)
    : undefined;
  // A version is never a version itself. A dish that was copied is saved before
  // its versions and is none then, even if it still is one in a dry run.
  const rootId = found
    ? found.copiedFrom
      ? found._id
      : (found.parentId ?? found._id)
    : undefined;
  let parentId = rootId === existing?._id ? undefined : rootId;
  // A recipe that was written here keeps its own lineage.
  if (existing && !existing.copiedFrom) parentId = existing.parentId;

  const parentMissing = !!parentOrigin && !found;
  const here = existing && (await contentOf(ctx, existing));
  // A source without translations takes none away from an unchanged text.
  const keepsTranslations =
    !!here && !content.translations && sameRecipe(here, content);
  if (keepsTranslations) {
    here.translations = undefined;
    here.language = content.language;
  }
  const action = !existing
    ? ("create" as const)
    : parentMissing || existing.parentId !== parentId || !same(here, content)
      ? ("update" as const)
      : ("unchanged" as const);

  const covered = !!existing && hasPhoto(existing);
  // A photo that was not copied here is left alone.
  const photoAction =
    !photo ||
    existing?.copiedImage === photo.id ||
    (covered && !existing?.copiedImage)
      ? null
      : covered
        ? ("replace" as const)
        : ("add" as const);

  return {
    existing,
    parentId,
    parentMissing,
    keepsTranslations,
    action,
    photoAction,
  };
}

export const compare = internalQuery({
  args: { recipe: copyValidator },
  returns: v.object({ action: actionValidator, photo: photoActionValidator }),
  handler: async (ctx, { recipe }) => {
    const { action, photoAction } = await plan(ctx, recipe);
    return { action, photo: photoAction };
  },
});

/**
 * Writes one recipe. The dish comes before its versions. A new recipe is
 * published; one that is here already keeps its visibility. The photo is
 * attached afterwards, by `dishImages.attach`.
 */
export const save = internalMutation({
  args: { recipe: copyValidator },
  returns: v.object({
    recipeId: v.id("recipes"),
    action: actionValidator,
    photo: photoActionValidator,
  }),
  handler: async (ctx, { recipe }) => {
    const found = await plan(ctx, recipe);
    const { existing, parentId, parentMissing, action, photoAction } = found;
    if (parentMissing) {
      throw new Error("The dish of this version has not been copied yet");
    }
    if (existing && action === "unchanged") {
      return { recipeId: existing._id, action, photo: photoAction };
    }

    const links = [];
    const ingredients = [];
    for (const { name, amount, entity, role, optional } of recipe.ingredients) {
      const ingredientId =
        entity && (await upsertIngredient(ctx, entity, { replace: true }));
      ingredients.push({ name, amount, ingredientId });
      if (ingredientId) links.push({ ingredientId, amount, role, optional });
    }

    const fields = {
      title: recipe.title,
      servings: recipe.servings,
      ingredients,
      steps: recipe.steps,
      tags: recipe.tags,
      minutes: recipe.minutes,
      sourceUrl: recipe.sourceUrl,
      ...(!found.keepsTranslations && {
        ...untranslated,
        language: recipe.language,
        translations: recipe.translations,
      }),
      parentId,
    };
    let recipeId: Id<"recipes">;
    if (existing) {
      recipeId = existing._id;
      await ctx.db.patch("recipes", recipeId, fields);
    } else {
      recipeId = await ctx.db.insert("recipes", {
        ...fields,
        owner: OWNER,
        visibility: "public",
        copiedFrom: recipe.origin,
      });
    }

    if (parentId) {
      // Versions written here move along to the dish.
      for (const visibility of ["public", "draft"] as const) {
        const versions = await ctx.db
          .query("recipes")
          .withIndex("by_visibility_and_parent", (q) =>
            q.eq("visibility", visibility).eq("parentId", recipeId),
          )
          .take(MAX_VERSIONS);
        for (const version of versions) {
          if (version.copiedFrom) continue;
          await ctx.db.patch("recipes", version._id, { parentId });
        }
      }
    }

    await syncRecipeIngredients(ctx, recipeId, links);
    await requestTranslation(ctx, recipeId);
    return { recipeId, action, photo: photoAction };
  },
});
