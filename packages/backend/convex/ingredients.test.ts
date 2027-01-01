// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.*s");

const setup = () => {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
};

describe("ingredients", () => {
  it("imports canonical ingredients, links recipes, and is idempotent", async () => {
    const t = setup();
    const payload = {
      ingredients: [
        { name: "Knoblauch", category: "vegetable" as const, pantry: false },
        {
          name: "Sojasauce",
          category: "sauce" as const,
          pantry: true,
          aliases: ["Sojasoße"],
        },
      ],
      recipes: [
        {
          title: "Test-Pfanne",
          servings: 2,
          tags: ["Quick", "Wok"],
          visibility: "public" as const,
          ingredients: [
            { name: "Knoblauch", amount: "2 Zehen", role: "aromatic" as const },
            {
              name: "Sojasoße",
              canonicalName: "Sojasauce",
              amount: "2 EL",
              role: "sauce" as const,
            },
          ],
          steps: [
            {
              text: "Knoblauch anbraten und mit Sojasoße ablöschen.",
              uses: ["Knoblauch", "Sojasoße"],
            },
          ],
        },
      ],
    };

    const first = await t.mutation(internal.ingredients.importRecipes, payload);
    expect(first).toEqual({
      ingredientsUpserted: 2,
      recipesCreated: 1,
      recipesUpdated: 0,
    });

    const second = await t.mutation(
      internal.ingredients.importRecipes,
      payload,
    );
    expect(second).toEqual({
      ingredientsUpserted: 2,
      recipesCreated: 0,
      recipesUpdated: 1,
    });

    const allIngredients = await t.query(internal.ingredients.list, {});
    expect(allIngredients).toHaveLength(2);

    const byGarlic = await t.query(internal.ingredients.recipesByIngredient, {
      name: "knoblauch",
    });
    expect(byGarlic).toHaveLength(1);
    expect(byGarlic[0]).toMatchObject({
      title: "Test-Pfanne",
      amount: "2 Zehen",
      visibility: "public",
    });

    // Public recipe query strips internal ingredientId.
    const pub = await t.query(api.site.recipe, { recipeId: byGarlic[0]._id });
    expect(pub?.ingredients).toEqual([
      { name: "Knoblauch", amount: "2 Zehen" },
      { name: "Sojasoße", amount: "2 EL" },
    ]);
  });

  it("serves arbitrary languages via translations and falls back cleanly", async () => {
    const t = setup();
    await t.mutation(internal.ingredients.importRecipes, {
      ingredients: [
        {
          name: "Knoblauch",
          category: "vegetable",
          pantry: false,
          names: { de: "Knoblauch", en: "Garlic", fr: "Ail" },
        },
      ],
      recipes: [
        {
          title: "Knoblauch-Suppe",
          servings: 2,
          tags: ["Soup"],
          visibility: "public",
          language: "de",
          ingredients: [{ name: "Knoblauch", amount: "4 Zehen" }],
          steps: [{ text: "Knoblauch kochen.", uses: ["Knoblauch"] }],
          translations: {
            en: {
              title: "Garlic Soup",
              ingredients: [{ name: "Garlic", amount: "4 cloves" }],
              steps: [{ text: "Simmer the garlic.", uses: ["Garlic"] }],
            },
            fr: {
              title: "Soupe à l'ail",
              ingredients: [{ name: "Ail", amount: "4 gousses" }],
              steps: [{ text: "Faire mijoter l'ail.", uses: ["Ail"] }],
            },
          },
        },
      ],
    });

    const [enDish] = await t.query(api.site.cookbook, { lang: "en-US" });
    expect(enDish.title).toBe("Garlic Soup");
    expect(enDish.language).toBe("en");
    // Empty, but there: a site loaded before still walks the list.
    expect(enDish.languages).toEqual([]);
    expect(enDish.words).toEqual(
      expect.arrayContaining([
        "Knoblauch-Suppe",
        "Garlic Soup",
        "Soupe à l'ail",
      ]),
    );

    const frPage = await t.query(api.site.recipe, {
      recipeId: enDish._id,
      lang: "fr",
    });
    expect(frPage?.title).toBe("Soupe à l'ail");
    expect(frPage?.language).toBe("fr");
    expect(frPage?.ingredients).toEqual([{ name: "Ail", amount: "4 gousses" }]);

    // An unknown language falls back to English, as the site's selector does.
    const fallback = await t.query(api.site.recipe, {
      recipeId: enDish._id,
      lang: "ja",
    });
    expect(fallback?.title).toBe("Garlic Soup");
    expect(fallback?.language).toBe("en");
  });

  it("refuses recipes that the kitchen app could not open", async () => {
    const t = setup();
    const recipe = {
      title: "Nudeln",
      servings: 2,
      tags: [],
      visibility: "public" as const,
      ingredients: [{ name: "Salz", amount: "1 TL" }],
      steps: [{ text: "Kochen.", uses: ["Salz"] }],
    };
    const twice = [...recipe.ingredients, { name: "Salz", amount: "1 EL" }];
    const load = (changed: object) =>
      t.mutation(internal.ingredients.importRecipes, {
        ingredients: [],
        recipes: [{ ...recipe, ...changed }],
      });
    await expect(load({ ingredients: twice })).rejects.toThrow("Nudeln");
    const en = { title: "Pasta", ingredients: twice, steps: recipe.steps };
    await expect(load({ translations: { en } })).rejects.toThrow("(en)");
    expect(await t.query(api.site.cookbook, {})).toEqual([]);
    await load({});
  });
});
