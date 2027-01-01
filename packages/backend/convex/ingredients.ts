import { v, type Infer } from "convex/values";
import { parseRecipe, sameRecipe } from "./cooking";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import { OWNER } from "./recipes";
import {
  ingredientCategoryValidator,
  ingredientRoleValidator,
  recipeFields,
  recipeTranslationValidator,
} from "./schema";
import { realignVersions, requestTranslation, untranslated } from "./translate";

type IngredientCategory = Infer<typeof ingredientCategoryValidator>;
type IngredientRole = Infer<typeof ingredientRoleValidator>;

const MAX_INGREDIENTS_PER_RECIPE = 60;
const MAX_INGREDIENT_LIST = 500;

/** Canonical lookup key for deduplicating ingredients. */
export function ingredientKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

const ingredientInputValidator = v.object({
  name: v.string(),
  category: ingredientCategoryValidator,
  pantry: v.boolean(),
  aliases: v.optional(v.array(v.string())),
  names: v.optional(v.record(v.string(), v.string())),
});

const recipeIngredientInputValidator = v.object({
  name: v.string(),
  /** Canonical ingredient name if different from the display name. */
  canonicalName: v.optional(v.string()),
  amount: v.string(),
  role: v.optional(ingredientRoleValidator),
  optional: v.optional(v.boolean()),
});

const importRecipeValidator = v.object({
  title: v.string(),
  servings: v.number(),
  tags: v.array(v.string()),
  visibility: v.union(v.literal("draft"), v.literal("public")),
  language: v.optional(v.string()),
  translations: v.optional(v.record(v.string(), recipeTranslationValidator)),
  ingredients: v.array(recipeIngredientInputValidator),
  steps: recipeFields.steps,
});

/**
 * Inserts or updates a canonical ingredient entity by normalized key. An update
 * keeps the aliases and names the input leaves out, unless `replace` is set.
 */
export async function upsertIngredient(
  ctx: MutationCtx,
  input: {
    name: string;
    category: IngredientCategory;
    pantry: boolean;
    aliases?: string[];
    names?: Record<string, string>;
  },
  { replace = false } = {},
): Promise<Id<"ingredients">> {
  const name = input.name.trim();
  const key = ingredientKey(name);
  const existing = await ctx.db
    .query("ingredients")
    .withIndex("by_key", (q) => q.eq("key", key))
    .first();
  if (existing) {
    await ctx.db.patch("ingredients", existing._id, {
      name,
      category: input.category,
      pantry: input.pantry,
      ...(replace || input.aliases !== undefined
        ? { aliases: input.aliases }
        : {}),
      ...(replace || input.names !== undefined ? { names: input.names } : {}),
    });
    return existing._id;
  }
  return await ctx.db.insert("ingredients", {
    name,
    key,
    category: input.category,
    pantry: input.pantry,
    ...(input.aliases && input.aliases.length > 0
      ? { aliases: input.aliases }
      : {}),
    ...(input.names ? { names: input.names } : {}),
  });
}

/** Replaces the join-table rows linking a recipe to its ingredient entities. */
export async function syncRecipeIngredients(
  ctx: MutationCtx,
  recipeId: Id<"recipes">,
  links: Array<{
    ingredientId: Id<"ingredients">;
    amount: string;
    role?: IngredientRole;
    optional?: boolean;
  }>,
): Promise<void> {
  const existing = await ctx.db
    .query("recipeIngredients")
    .withIndex("by_recipe", (q) => q.eq("recipeId", recipeId))
    .take(MAX_INGREDIENTS_PER_RECIPE * 2);
  for (const row of existing) {
    await ctx.db.delete("recipeIngredients", row._id);
  }
  for (const link of links) {
    await ctx.db.insert("recipeIngredients", {
      recipeId,
      ingredientId: link.ingredientId,
      amount: link.amount,
      ...(link.role !== undefined ? { role: link.role } : {}),
      ...(link.optional !== undefined ? { optional: link.optional } : {}),
    });
  }
}

/** Refuses what the kitchen app could not open, in any of its languages. */
function checkCookable(recipe: Infer<typeof importRecipeValidator>) {
  const texts = { original: recipe, ...recipe.translations };
  for (const [language, text] of Object.entries(texts)) {
    if (!parseRecipe({ ...text, servings: recipe.servings })) {
      throw new Error(
        `"${recipe.title}" (${language}) cannot be cooked: check for ingredients listed twice, "uses" that are no ingredient, and texts or lists that are too long.`,
      );
    }
  }
}

/**
 * Idempotently imports canonical ingredients and recipes for the owner.
 * Matching recipes (same owner and title) are updated in place.
 */
export const importRecipes = internalMutation({
  args: {
    ingredients: v.array(ingredientInputValidator),
    recipes: v.array(importRecipeValidator),
  },
  returns: v.object({
    ingredientsUpserted: v.number(),
    recipesCreated: v.number(),
    recipesUpdated: v.number(),
  }),
  handler: async (ctx, args) => {
    const idByKey = new Map<string, Id<"ingredients">>();
    for (const item of args.ingredients) {
      const id = await upsertIngredient(ctx, item);
      idByKey.set(ingredientKey(item.name), id);
      for (const alias of item.aliases ?? []) {
        const aliasKey = ingredientKey(alias);
        if (!idByKey.has(aliasKey)) idByKey.set(aliasKey, id);
      }
    }

    let recipesCreated = 0;
    let recipesUpdated = 0;

    for (const recipe of args.recipes) {
      checkCookable(recipe);
      const storedIngredients: Array<{
        name: string;
        amount: string;
        ingredientId: Id<"ingredients">;
      }> = [];
      const links: Array<{
        ingredientId: Id<"ingredients">;
        amount: string;
        role?: IngredientRole;
        optional?: boolean;
      }> = [];

      for (const item of recipe.ingredients) {
        const lookupName = item.canonicalName ?? item.name;
        const key = ingredientKey(lookupName);
        let ingredientId = idByKey.get(key);
        if (!ingredientId) {
          const found = await ctx.db
            .query("ingredients")
            .withIndex("by_key", (q) => q.eq("key", key))
            .first();
          ingredientId = found
            ? found._id
            : await upsertIngredient(ctx, {
                name: lookupName,
                category: "other",
                pantry: false,
              });
          idByKey.set(key, ingredientId);
        }
        storedIngredients.push({
          name: item.name,
          amount: item.amount,
          ingredientId,
        });
        links.push({
          ingredientId,
          amount: item.amount,
          role: item.role,
          optional: item.optional,
        });
      }

      const existing = await ctx.db
        .query("recipes")
        .withIndex("by_owner_and_title", (q) =>
          q.eq("owner", OWNER).eq("title", recipe.title),
        )
        .first();

      let recipeId: Id<"recipes">;
      if (existing) {
        const rewritten = !sameRecipe(existing, {
          ...recipe,
          ingredients: storedIngredients,
        });
        await ctx.db.patch("recipes", existing._id, {
          ...(rewritten && untranslated),
          servings: recipe.servings,
          ingredients: storedIngredients,
          steps: recipe.steps,
          tags: recipe.tags,
          visibility: recipe.visibility,
          ...(recipe.language !== undefined
            ? { language: recipe.language }
            : {}),
          ...(recipe.translations !== undefined
            ? {
                translations: recipe.translations,
                // Not what `translate.ts` wrote, so it may redo them.
                translationRevision: undefined,
              }
            : {}),
        });
        recipeId = existing._id;
        const reworded = Object.entries(recipe.translations ?? {}).some(
          ([code, text]) => {
            const before = existing.translations?.[code];
            const { servings } = recipe;
            return (
              !before ||
              !sameRecipe({ ...before, servings }, { ...text, servings })
            );
          },
        );
        if (reworded && !existing.parentId) {
          await realignVersions(ctx, recipeId);
        }
        recipesUpdated++;
      } else {
        recipeId = await ctx.db.insert("recipes", {
          owner: OWNER,
          title: recipe.title,
          servings: recipe.servings,
          ingredients: storedIngredients,
          steps: recipe.steps,
          tags: recipe.tags,
          visibility: recipe.visibility,
          ...(recipe.language !== undefined
            ? { language: recipe.language }
            : {}),
          ...(recipe.translations !== undefined
            ? { translations: recipe.translations }
            : {}),
        });
        recipesCreated++;
      }

      await syncRecipeIngredients(ctx, recipeId, links);
      await requestTranslation(ctx, recipeId);
    }

    return {
      ingredientsUpserted: args.ingredients.length,
      recipesCreated,
      recipesUpdated,
    };
  },
});

/** Lists canonical ingredients, optionally filtered by category. */
export const list = internalQuery({
  args: { category: v.optional(ingredientCategoryValidator) },
  returns: v.array(
    v.object({
      _id: v.id("ingredients"),
      name: v.string(),
      key: v.string(),
      category: ingredientCategoryValidator,
      pantry: v.boolean(),
      aliases: v.optional(v.array(v.string())),
      names: v.optional(v.record(v.string(), v.string())),
    }),
  ),
  handler: async (ctx, { category }) => {
    const rows = category
      ? await ctx.db
          .query("ingredients")
          .withIndex("by_category", (q) => q.eq("category", category))
          .take(MAX_INGREDIENT_LIST)
      : await ctx.db.query("ingredients").take(MAX_INGREDIENT_LIST);
    return rows.map(({ _id, name, key, category, pantry, aliases, names }) => ({
      _id,
      name,
      key,
      category,
      pantry,
      ...(aliases !== undefined ? { aliases } : {}),
      ...(names !== undefined ? { names } : {}),
    }));
  },
});

/** Finds recipes that use a given canonical ingredient key. */
export const recipesByIngredient = internalQuery({
  args: { name: v.string() },
  returns: v.array(
    v.object({
      _id: v.id("recipes"),
      title: v.string(),
      amount: v.string(),
      visibility: v.union(v.literal("draft"), v.literal("public")),
    }),
  ),
  handler: async (ctx, { name }) => {
    const entity = await ctx.db
      .query("ingredients")
      .withIndex("by_key", (q) => q.eq("key", ingredientKey(name)))
      .first();
    if (!entity) return [];
    const links = await ctx.db
      .query("recipeIngredients")
      .withIndex("by_ingredient", (q) => q.eq("ingredientId", entity._id))
      .take(200);
    const results: Array<{
      _id: Id<"recipes">;
      title: string;
      amount: string;
      visibility: "draft" | "public";
    }> = [];
    for (const link of links) {
      const recipe = await ctx.db.get("recipes", link.recipeId);
      if (!recipe) continue;
      results.push({
        _id: recipe._id,
        title: recipe.title,
        amount: link.amount,
        visibility: recipe.visibility,
      });
    }
    return results;
  },
});
