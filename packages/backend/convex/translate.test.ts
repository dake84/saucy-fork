// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { kitchenLimiter } from "./kitchenLimits";
import schema from "./schema";
import { checkTranslation, type Text } from "./translation";

// What Claude answers, one entry per request, and what it was sent.
const claude = vi.hoisted(() => ({
  answers: [] as unknown[],
  requests: [] as string[],
}));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = {
      messages: {
        stream: (request: unknown) => ({
          finalMessage: async () => {
            claude.requests.push(JSON.stringify(request));
            const next = claude.answers.shift();
            if (next === undefined) throw new Error("No answer prepared");
            return {
              stop_reason: "end_turn",
              content: [{ type: "text", text: JSON.stringify(next) }],
            };
          },
        }),
      },
    };
  },
}));

const modules = import.meta.glob("./**/*.*s");
const setup = () => {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
};
type Test = ReturnType<typeof setup>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
  vi.spyOn(console, "error").mockImplementation(() => {});
  claude.answers.length = 0;
  claude.requests.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** Runs what was scheduled, and what that schedules. */
const settle = (t: Test) => t.finishAllScheduledFunctions(vi.runAllTimers);

const german: Text = {
  title: "Tomatensuppe",
  ingredients: [
    { name: "Tomaten", amount: "400 g" },
    { name: "Olivenöl", amount: "2 EL" },
  ],
  steps: [
    { text: "Öl bei 180 °C erhitzen.", uses: ["Olivenöl"] },
    {
      text: "Tomaten 20 Minuten kochen.",
      uses: ["Tomaten"],
      timer: { label: "Suppe", minutes: 20 },
    },
  ],
};
const english: Text = {
  title: "Tomato soup",
  ingredients: [
    { name: "tomatoes", amount: "400 g" },
    { name: "olive oil", amount: "2 tbsp" },
  ],
  steps: [
    { text: "Heat the oil to 180 °C.", uses: ["olive oil"] },
    {
      text: "Simmer the tomatoes for 20 minutes.",
      uses: ["tomatoes"],
      timer: { label: "Soup", minutes: 20 },
    },
  ],
};
const answer = (
  en: Text | null,
  { language = "de", de = null as Text | null, tags = [] as string[] } = {},
) => ({ language, de, en, tags });

const recipe = { ...german, servings: 2 };
const save = (t: Test) =>
  t.mutation(internal.kitchen.saveRecipe, { recipe, minutes: 30, talk: [] });
const stored = (t: Test, id: Id<"recipes">) =>
  t.run(async (ctx) => (await ctx.db.get("recipes", id))!);
const inEnglish = async (t: Test, recipeId: Id<"recipes">) => {
  const page = await t.query(api.site.recipe, { recipeId, lang: "en" });
  return page && { title: page.title, language: page.language };
};
const add = (t: Test, fields: object = {}) =>
  t.run((ctx) =>
    ctx.db.insert("recipes", {
      ...recipe,
      owner: "owner",
      tags: [],
      visibility: "public",
      ...fields,
    }),
  );

describe("a saved recipe", () => {
  it("shows the original until it is translated, then both", async () => {
    const t = setup();
    claude.answers.push(answer(english));
    const id = await save(t);
    expect(await inEnglish(t, id)).toEqual({ title: "Tomatensuppe" });
    await settle(t);
    expect(await stored(t, id)).toMatchObject({
      ...german,
      language: "de",
      translations: { en: english },
    });
    const page = await t.query(api.site.recipe, { recipeId: id, lang: "en" });
    expect(page).toMatchObject({ ...english, language: "en" });
  });

  it("gets German and English if written in a third language", async () => {
    const t = setup();
    claude.answers.push(answer(english, { language: "fr", de: german }));
    const id = await add(t, { title: "Soupe" });
    await t.action(internal.translate.recipe, { recipeId: id, attempt: 1 });
    expect(await stored(t, id)).toMatchObject({
      title: "Soupe",
      language: "fr",
      translations: { de: german, en: english },
    });
  });

  it("sends nothing private along", async () => {
    const t = setup();
    claude.answers.push(answer(english));
    await t.run((ctx) =>
      ctx.db.insert("households", {
        owner: "owner",
        about: "Geheimer Haushalt",
        reading: {
          portions: 2,
          cookingDays: [],
          vegetarian: false,
          points: [],
        },
        showName: false,
      }),
    );
    await t.mutation(internal.kitchen.saveRecipe, {
      recipe,
      minutes: 30,
      talk: [{ role: "user", text: "Geheimes Gespräch" }],
    });
    await settle(t);
    expect(claude.requests).toHaveLength(1);
    expect(claude.requests[0]).not.toContain("Geheim");
  });

  it("does nothing without a key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const t = setup();
    await save(t);
    await settle(t);
    expect(claude.requests).toEqual([]);
  });
});

describe("a translation that does not fit", () => {
  const with1 = (change: Partial<Text>) => ({ ...english, ...change });
  const [oil, simmer] = english.steps;
  const [tomatoes, olive] = english.ingredients;
  const wrong: [string, Text][] = [
    ["a missing ingredient", with1({ ingredients: [tomatoes] })],
    ["a missing step", with1({ steps: [oil] })],
    [
      "another amount",
      with1({ ingredients: [{ ...tomatoes, amount: "500 g" }, olive] }),
    ],
    [
      "another unit",
      with1({ ingredients: [{ ...tomatoes, amount: "400 ml" }, olive] }),
    ],
    [
      "a German spoon",
      with1({ ingredients: [tomatoes, { ...olive, amount: "2 EL" }] }),
    ],
    [
      "another spoon",
      with1({ ingredients: [tomatoes, { ...olive, amount: "2 tsp" }] }),
    ],
    [
      "degrees in Fahrenheit",
      with1({ steps: [{ ...oil, text: "Heat the oil to 180 °F." }, simmer] }),
    ],
    [
      "uses of another ingredient",
      with1({ steps: [{ ...oil, uses: ["tomatoes"] }, simmer] }),
    ],
    [
      "uses of no ingredient",
      with1({ steps: [{ ...oil, uses: ["oil"] }, simmer] }),
    ],
    [
      "another timer",
      with1({
        steps: [oil, { ...simmer, timer: { label: "Soup", minutes: 25 } }],
      }),
    ],
    [
      "no timer",
      with1({
        steps: [oil, { text: simmer.text, uses: simmer.uses }],
      }),
    ],
  ];

  it.each(wrong)("with %s is refused", (_, translated) => {
    expect(checkTranslation(german, translated, "de", "en")).toBeNull();
  });

  it("fits although the cook wrote El and Tl", () => {
    for (const [cooks, spoon] of [
      ["2 El", "2 tbsp"],
      ["2 Tl", "2 tsp"],
    ]) {
      const source = {
        title: "Öl",
        ingredients: [{ name: "Öl", amount: cooks }],
        steps: [{ text: "Gießen.", uses: ["Öl"] }],
      };
      const translated = {
        title: "Oil",
        ingredients: [{ name: "oil", amount: spoon }],
        steps: [{ text: "Pour.", uses: ["oil"] }],
      };
      expect(checkTranslation(source, translated, "de", "en")).toEqual(
        translated,
      );
    }
  });

  it("is told from one that fits", () => {
    expect(checkTranslation(german, english, "de", "en")).toEqual(english);
    const comma = {
      ...german,
      ingredients: [{ name: "Tomaten", amount: "1,5 kg" }],
      steps: [{ text: "Kochen.", uses: ["Tomaten"] }],
    };
    const point = {
      title: "Tomato soup",
      ingredients: [{ name: "tomatoes", amount: "1.5 kg" }],
      steps: [{ text: "Cook.", uses: ["tomatoes"] }],
    };
    expect(checkTranslation(comma, point, "de", "en")).toEqual(point);
  });

  it("is not stored, and asked for a limited number of times", async () => {
    const t = setup();
    // Two answers per attempt, three attempts.
    for (let i = 0; i < 8; i++) {
      claude.answers.push(answer(wrong[0][1]));
    }
    const id = await save(t);
    await settle(t);
    expect(claude.requests).toHaveLength(6);
    const after = await stored(t, id);
    expect(after.translations).toBeUndefined();
    expect(after.language).toBeUndefined();
    expect(after.visibility).toBe("public");
  });
});

describe("a failure while translating", () => {
  it("keeps the recipe saved and published, and is tried again", async () => {
    const t = setup();
    // The first attempt finds no answer.
    const id = await save(t);
    await t.finishInProgressScheduledFunctions();
    vi.advanceTimersByTime(0);
    await t.finishInProgressScheduledFunctions();
    expect(await inEnglish(t, id)).toEqual({ title: "Tomatensuppe" });
    claude.answers.push(answer(english));
    await settle(t);
    expect(await inEnglish(t, id)).toEqual({
      title: "Tomato soup",
      language: "en",
    });
  });
});

describe("a version", () => {
  const changed = {
    ...recipe,
    ingredients: [
      { name: "Tomaten", amount: "400 g" },
      { name: "Olivenöl", amount: "3 EL" },
      { name: "Basilikum", amount: "1 Bund" },
    ],
    steps: [
      german.steps[0],
      german.steps[1],
      { text: "Mit Basilikum bestreuen.", uses: ["Basilikum"] },
    ],
  };
  // Claude words everything anew.
  const anew: Text = {
    title: "Soup of tomatoes",
    ingredients: [
      { name: "ripe tomatoes", amount: "400 g" },
      { name: "oil of olives", amount: "3 tbsp" },
      { name: "basil", amount: "1 bunch" },
    ],
    steps: [
      { text: "Warm oil to 180 °C.", uses: ["oil of olives"] },
      {
        text: "Boil 20 minutes.",
        uses: ["ripe tomatoes"],
        timer: { label: "Pot", minutes: 20 },
      },
      { text: "Scatter the basil on top.", uses: ["basil"] },
    ],
  };

  it("keeps the original's words for what did not change", async () => {
    const t = setup();
    const original = await add(t, {
      language: "de",
      translations: { en: english },
    });
    claude.answers.push(answer(anew));
    const id = await t.mutation(internal.kitchen.saveVariant, {
      sourceId: original,
      recipe: changed,
      minutes: 30,
      talk: [],
    });
    await settle(t);
    const { translations, translationRevision } = await stored(t, id!);
    expect(translationRevision).toBe(1);
    expect(translations?.en).toEqual({
      title: english.title,
      ingredients: [
        english.ingredients[0],
        { name: "olive oil", amount: "3 tbsp" },
        { name: "basil", amount: "1 bunch" },
      ],
      steps: [
        english.steps[0],
        english.steps[1],
        { text: "Scatter the basil on top.", uses: ["basil"] },
      ],
    });
    const page = await t.query(api.site.recipe, { recipeId: id!, lang: "en" });
    expect(page?.changes).toMatchObject({ steps: 1 });
    expect(page?.changes?.ingredients.map(({ name }) => name)).toEqual([
      "basil",
      "olive oil",
    ]);
  });

  it("takes no words of a translation that does not pass", async () => {
    const t = setup();
    const ounces = {
      ...english,
      ingredients: [
        { name: "tomatoes", amount: "14 oz" },
        english.ingredients[1],
      ],
    };
    const original = await add(t, {
      language: "de",
      translations: { en: ounces },
    });
    const renamed = await add(t, { title: "Rote Suppe", parentId: original });
    const same = await add(t, { servings: 4, parentId: original });
    const own = { ...english, title: "Red soup" };
    claude.answers.push(answer(own), answer(english));
    for (const recipeId of [renamed, same]) {
      await t.action(internal.translate.recipe, { recipeId, attempt: 1 });
    }
    expect(claude.requests).toHaveLength(2);
    expect((await stored(t, renamed)).translations?.en).toEqual(own);
    expect((await stored(t, same)).translations?.en).toEqual(english);
  });

  it("takes over the words of an original translated after it", async () => {
    const t = setup();
    const original = await add(t);
    const version = await add(t, { title: "Rote Suppe", parentId: original });
    const own: Text = {
      title: "Red soup",
      ingredients: [
        { name: "ripe tomatoes", amount: "400 g" },
        english.ingredients[1],
      ],
      steps: [
        english.steps[0],
        { ...english.steps[1], uses: ["ripe tomatoes"] },
      ],
    };
    // Both attempts at the original fail, the version succeeds alone.
    claude.answers.push({}, {}, answer(own));
    await t.action(internal.translate.recipe, {
      recipeId: version,
      attempt: 3,
    });
    const before = (await stored(t, version)).translations?.en;
    expect(before).toBeDefined();

    claude.answers.push(answer(english), answer(own));
    await t.action(internal.translate.recipe, {
      recipeId: original,
      attempt: 1,
    });
    // The old one stays until the new one is there.
    expect((await stored(t, version)).translations?.en).toEqual(before);
    await settle(t);
    expect((await stored(t, version)).translations?.en).toEqual({
      ...english,
      title: "Red soup",
    });
  });

  it("waits again if the original got other words meanwhile", async () => {
    const t = setup();
    const original = await add(t, {
      language: "de",
      translations: { en: { ...english, title: "Soup of tomatoes" } },
    });
    const version = await add(t, { title: "Rote Suppe", parentId: original });
    await t.mutation(internal.translate.save, {
      recipeId: version,
      source: { ...recipe, title: "Rote Suppe" },
      language: "de",
      translations: { en: { ...english, title: "Red soup" } },
      tags: [],
      force: false,
      originalTranslations: { en: english },
    });
    expect((await stored(t, version)).translationRevision).toBe(0);
    claude.answers.push(answer({ ...english, title: "Red soup" }));
    await settle(t);
    expect((await stored(t, version)).translationRevision).toBe(1);
  });

  it("translates an original that has nothing yet first", async () => {
    const t = setup();
    const original = await add(t);
    const version = await add(t, {
      ...changed,
      parentId: original,
    });
    claude.answers.push(answer(english), answer(anew));
    await t.action(internal.translate.recipe, {
      recipeId: version,
      attempt: 1,
    });
    expect((await stored(t, original)).translations?.en).toEqual(english);
    expect((await stored(t, version)).translations?.en?.title).toBe(
      english.title,
    );
  });

  it("asks nobody if it says nothing new", async () => {
    const t = setup();
    const original = await add(t, {
      language: "de",
      translations: { en: english },
    });
    const version = await add(t, { servings: 4, parentId: original });
    await t.action(internal.translate.recipe, {
      recipeId: version,
      attempt: 1,
    });
    expect(claude.requests).toEqual([]);
    expect((await stored(t, version)).translations).toEqual({ en: english });
  });

  it("is translated after a cooking with changes", async () => {
    const t = setup();
    const original = await add(t, {
      language: "de",
      translations: { en: english },
    });
    claude.answers.push(answer(anew));
    await t.mutation(internal.cookings.record, {
      sessionId: "s1",
      recipeId: original,
      recipe: changed,
      notes: ["Geheime Notiz"],
      draft: null,
    });
    await settle(t);
    const all = await t.run((ctx) => ctx.db.query("recipes").collect());
    expect(all[1].translations?.en?.ingredients[2].name).toBe("basil");
    expect(claude.requests.join()).not.toContain("Geheime");
  });
});

describe("a recipe from the chat", () => {
  it("is translated when the cooking is recorded", async () => {
    const t = setup();
    const original = await add(t, {
      title: "Brot",
      language: "de",
      translations: { en: english },
    });
    claude.answers.push(answer(english));
    await t.mutation(internal.cookings.record, {
      sessionId: "s1",
      recipeId: original,
      recipe: { ...recipe, title: "Brot" },
      notes: [],
      draft: recipe,
    });
    await settle(t);
    const all = await t.run((ctx) => ctx.db.query("recipes").collect());
    expect(all[1]).toMatchObject({
      title: "Tomatensuppe",
      language: "de",
      translations: { en: english },
    });
  });
});

describe("a changed text", () => {
  const cooked = { ...recipe, title: "Tomatensuppe mit Basilikum" };
  const record = (t: Test, recipeId: string, version: typeof recipe) =>
    t.mutation(internal.cookings.record, {
      sessionId: "s1",
      recipeId,
      recipe: version,
      notes: [],
      draft: null,
    });
  const version = async (t: Test) =>
    (await t.run((ctx) => ctx.db.query("recipes").collect()))[1];

  it("keeps no old translation", async () => {
    const t = setup();
    const original = await add(t);
    // The original, then the version.
    claude.answers.push(answer(english), answer(english));
    await record(t, original, cooked);
    await settle(t);
    expect((await version(t)).translations?.en).toBeDefined();

    await record(t, original, { ...cooked, title: "Rote Suppe" });
    const changed = await version(t);
    expect(changed.title).toBe("Rote Suppe");
    expect(changed.translations).toBeUndefined();
    expect(changed.language).toBeUndefined();
  });

  it("is not given a translation of the old one", async () => {
    const t = setup();
    const id = await add(t);
    await t.run((ctx) => ctx.db.patch("recipes", id, { title: "Neue Suppe" }));
    await t.mutation(internal.translate.save, {
      recipeId: id,
      source: recipe,
      language: "de",
      translations: { en: english },
      tags: [],
      force: false,
    });
    expect((await stored(t, id)).translations).toBeUndefined();
  });

  it("is noticed when the cookbook is loaded again", async () => {
    const t = setup();
    const load = (title: string, amount: string) =>
      t.mutation(internal.ingredients.importRecipes, {
        ingredients: [],
        recipes: [
          {
            title,
            servings: 2,
            tags: [],
            visibility: "public",
            ingredients: [{ name: "Salz", amount }],
            steps: [{ text: "Kochen.", uses: ["Salz"] }],
          },
        ],
      });
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    await load("Brühe", "1 TL");
    const [{ _id }] = await t.run((ctx) => ctx.db.query("recipes").collect());
    await t.run((ctx) =>
      ctx.db.patch("recipes", _id, {
        language: "de",
        translations: { en: english },
      }),
    );
    await load("Brühe", "1 TL");
    expect((await stored(t, _id)).translations).toBeDefined();
    await load("Brühe", "2 TL");
    expect((await stored(t, _id)).translations).toBeUndefined();
  });

  it("can be redone after the cookbook brought its own", async () => {
    const t = setup();
    const load = () =>
      t.mutation(internal.ingredients.importRecipes, {
        ingredients: [],
        recipes: [
          {
            ...recipe,
            tags: [],
            visibility: "public",
            language: "de",
            translations: { en: english },
          },
        ],
      });
    const id = await add(t, { translationRevision: 1 });
    await load();
    expect((await stored(t, id)).translationRevision).toBeUndefined();
  });
});

describe("tags", () => {
  it("named alone leave the translation to be redone", async () => {
    const t = setup();
    const old = { ...english, title: "Soup, tomato" };
    const id = await add(t, {
      language: "de",
      translations: { en: old },
      tags: ["Soup"],
    });
    const named = answer(english, { tags: ["Suppe"] });
    claude.answers.push(named, named);
    await t.action(internal.translate.recipe, { recipeId: id, attempt: 1 });
    expect((await stored(t, id)).translations).toEqual({ en: old });
    expect(
      await t.action(internal.translate.backfill, { retranslate: true }),
    ).toEqual({ translated: 1, failed: 0, left: 0 });
    expect((await stored(t, id)).translations).toEqual({ en: english });
  });

  it("are shown in both languages and stay the same tag", async () => {
    const t = setup();
    const id = await add(t, {
      language: "de",
      translations: { en: english },
      tags: ["Soup"],
    });
    claude.answers.push(answer(english, { tags: ["Suppe"] }));
    await t.action(internal.translate.recipe, { recipeId: id, attempt: 1 });
    for (const [lang, label] of [
      ["de", "Suppe"],
      ["en", "Soup"],
    ]) {
      const [dish] = await t.query(api.site.cookbook, { lang });
      expect(dish).toMatchObject({ tags: ["Soup"], tagLabels: [label] });
      expect(dish.words).toContain("Suppe");
      const page = await t.query(api.site.recipe, { recipeId: id, lang });
      expect(page).toMatchObject({ tags: ["Soup"], tagLabels: [label] });
    }
  });
});

describe("the daily limit", () => {
  it("stops the calls and leaves the recipe published", async () => {
    const t = setup();
    await t.run((ctx) =>
      kitchenLimiter.limit(ctx, "translation", { count: 60 }),
    );
    const id = await save(t);
    await settle(t);
    expect(
      await t.action(internal.translate.backfill, { retranslate: true }),
    ).toEqual({ translated: 0, failed: 0, left: 1, limited: true });
    expect(claude.requests).toEqual([]);
    const after = await stored(t, id);
    expect(after.visibility).toBe("public");
    expect(after.translationFailedAt).toBeUndefined();
  });
});

describe("the backfill", () => {
  const backfill = (t: Test, args: object = {}) =>
    t.action(internal.translate.backfill, args);

  it("adds what is missing, a few per run, and may run again", async () => {
    const t = setup();
    await add(t, { title: "Eins" });
    await add(t, { title: "Zwei" });
    await add(t, { visibility: "draft" });
    claude.answers.push(answer(english), answer(english));
    expect(await backfill(t, { limit: 1 })).toEqual({
      translated: 1,
      failed: 0,
      left: 1,
    });
    expect(await backfill(t)).toEqual({ translated: 1, failed: 0, left: 0 });
    expect(await backfill(t)).toEqual({ translated: 0, failed: 0, left: 0 });
    expect(claude.requests).toHaveLength(2);
  });

  it("redoes a translation once, and only with a checked one", async () => {
    const t = setup();
    const old = { ...english, title: "Soup, tomato" };
    const id = await add(t, { language: "de", translations: { en: old } });
    expect(await backfill(t)).toEqual({ translated: 0, failed: 0, left: 0 });

    const broken = { ...english, ingredients: [] };
    claude.answers.push(answer(broken), answer(broken));
    expect(await backfill(t, { retranslate: true })).toEqual({
      translated: 0,
      failed: 1,
      left: 1,
    });
    expect((await stored(t, id)).translations).toEqual({ en: old });

    claude.answers.push(answer(english));
    expect(await backfill(t, { retranslate: true })).toEqual({
      translated: 1,
      failed: 0,
      left: 0,
    });
    expect((await stored(t, id)).translations).toEqual({ en: english });
    await backfill(t, { retranslate: true });
    expect(claude.requests).toHaveLength(3);
  });
});
