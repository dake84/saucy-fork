// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { WithoutSystemFields } from "convex/server";
import { COMMENT_LENGTH, NAME_LENGTH } from "./reviewLimits";
import schema from "./schema";

const modules = import.meta.glob("./**/*.*s");

const setup = () => {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
};
type Test = ReturnType<typeof setup>;
type Recipe = WithoutSystemFields<Doc<"recipes">>;

const base: Recipe = {
  owner: "owner",
  title: "Suppe",
  servings: 2,
  ingredients: [
    { name: "Tomaten", amount: "400 g" },
    { name: "Salz", amount: "1 TL" },
  ],
  steps: [{ text: "Alles kochen.", uses: ["Tomaten", "Salz"] }],
  tags: ["Soup"],
  visibility: "public",
};

const add = (t: Test, recipe: Partial<Recipe> = {}): Promise<Id<"recipes">> =>
  t.run((ctx) => ctx.db.insert("recipes", { ...base, ...recipe }));

const page = { numItems: 10, cursor: null };
const visitor = (subject: string) => ({
  subject,
  issuer: "https://api.workos.com/",
  email: "visitor@example.com",
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OWNER_WORKOS_USER_ID", "user_owner");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("cookbook", () => {
  it("lists dishes with their forks and never a draft", async () => {
    const t = setup();
    const dish = await add(t);
    await add(t, { title: "Geheim", visibility: "draft" });
    await add(t, { title: "Entwurf", visibility: "draft", parentId: dish });
    await add(t, {
      parentId: dish,
      ingredients: [
        { name: "Tomaten", amount: "400 g" },
        { name: "Kokosmilch", amount: "200 ml" },
      ],
    });

    const dishes = await t.query(api.site.cookbook, {});
    expect(dishes).toHaveLength(1);
    expect(dishes[0]).toMatchObject({ _id: dish, forkCount: 1, rating: null });
    expect(dishes[0].topForks[0].changes).toEqual({
      ingredients: [
        { kind: "added", name: "Kokosmilch", amount: "200 ml", was: null },
        { kind: "removed", name: "Salz", amount: "1 TL", was: null },
      ],
      steps: 0,
    });
    expect(dishes[0].words).toContain("Kokosmilch");
    expect(JSON.stringify(dishes)).not.toMatch(/Geheim|Entwurf|owner/);
  });

  it("says what a changed amount was before", async () => {
    const t = setup();
    const parentId = await add(t);
    await add(t, {
      parentId,
      ingredients: [
        { name: "Tomaten", amount: "400 g" },
        { name: "Salz", amount: "½ TL" },
      ],
    });
    const [dish] = await t.query(api.site.cookbook, {});
    expect(dish.topForks[0].changes.ingredients).toEqual([
      { kind: "amount", name: "Salz", amount: "½ TL", was: "1 TL" },
    ]);
  });

  it("compares a version without a translation in its own language", async () => {
    const t = setup();
    const parentId = await add(t, {
      language: "de",
      translations: {
        en: {
          title: "Soup",
          ingredients: [
            { name: "Tomatoes", amount: "400 g" },
            { name: "Salt", amount: "1 tsp" },
          ],
          steps: [],
        },
      },
    });
    const forkId = await add(t, {
      parentId,
      language: "de",
      ingredients: [
        { name: "Tomaten", amount: "400 g" },
        { name: "Salz", amount: "½ TL" },
      ],
    });
    const onlySalt = [
      { kind: "amount", name: "Salz", amount: "½ TL", was: "1 TL" },
    ];
    const [dish] = await t.query(api.site.cookbook, { lang: "en" });
    expect(dish.topForks[0].changes.ingredients).toEqual(onlySalt);
    // Untranslated is not renamed, so the site labels it by its changes.
    expect(dish.topForks[0]).toMatchObject({ title: "Suppe", renamed: false });
    const fork = await t.query(api.site.recipe, {
      recipeId: forkId,
      lang: "en",
    });
    expect(fork?.changes?.ingredients).toEqual(onlySalt);
  });

  it("puts the best rated forks first and keeps three", async () => {
    const t = setup();
    const parentId = await add(t);
    const rated = (title: string, sum: number, count: number) =>
      add(t, { title, parentId, ratings: { sum, count } });
    await rated("ok", 9, 3);
    await rated("best", 10, 2);
    await rated("good", 8, 2);
    await add(t, { title: "unrated", parentId });

    const [dish] = await t.query(api.site.cookbook, {});
    expect(dish.forkCount).toBe(4);
    expect(dish.topForks.map(({ title }) => title)).toEqual([
      "best",
      "good",
      "ok",
    ]);
  });
});

describe("a private original", () => {
  it("leaks nothing through its published versions", async () => {
    const t = setup();
    const secret = await add(t, {
      title: "Privates Original",
      visibility: "draft",
      ingredients: [{ name: "Geheimzutat", amount: "1" }],
      steps: [{ text: "Geheimschritt", uses: [] }],
    });
    const first = await add(t, { title: "Erste", parentId: secret });
    const second = await add(t, { title: "Zweite", parentId: secret });

    const dishes = await t.query(api.site.cookbook, {});
    expect(dishes.map(({ _id }) => _id)).toEqual([first]);
    const page = await t.query(api.site.recipe, { recipeId: second });
    expect(page?.head).toEqual({
      _id: first,
      title: "Erste",
      isOriginal: false,
    });
    const all = JSON.stringify([
      dishes,
      page,
      await t.query(api.site.recipe, { recipeId: first }),
    ]);
    expect(all).not.toMatch(/Geheim|Privates/);
    expect(all).not.toContain(secret);
    expect(await t.query(api.site.recipe, { recipeId: secret })).toBeNull();
  });
});

describe("recipe", () => {
  it("links a fork with its original and its siblings", async () => {
    const t = setup();
    const dish = await add(t);
    const fork = await add(t, { title: "Fork", parentId: dish });
    const other = await add(t, { title: "Other", parentId: dish });

    const page = await t.query(api.site.recipe, { recipeId: fork });
    expect(page?.head).toMatchObject({ _id: dish, isOriginal: true });
    expect(page?.versions.map(({ _id }) => _id)).toEqual([other]);
    const original = await t.query(api.site.recipe, { recipeId: dish });
    expect(original?.head).toBeNull();
    expect(original?.versions).toHaveLength(2);
    expect(page).not.toHaveProperty("owner");
    expect(page).not.toHaveProperty("parentId");
  });

  it("answers null for ids that are not one", async () => {
    const t = setup();
    expect(await t.query(api.site.recipe, { recipeId: "nope" })).toBeNull();
  });

  it("returns the photo with its AI flag", async () => {
    const t = setup();
    const recipeId = await t.run(async (ctx) => {
      const imageId = await ctx.storage.store(new Blob(["x"]));
      return ctx.db.insert("recipes", {
        ...base,
        imageId,
        imageVariants: [{ id: imageId, width: 480 }],
        imageIsAi: true,
      });
    });
    const page = await t.query(api.site.recipe, { recipeId });
    expect(page?.image?.isAi).toBe(true);
    expect(page?.image?.url).toBeTruthy();
  });
});

describe("ratings", () => {
  it("belong to one version and can be changed", async () => {
    const t = setup();
    const dish = await add(t);
    const fork = await add(t, { parentId: dish });
    const ann = t.withIdentity(visitor("user_ann"));
    const ben = t.withIdentity(visitor("user_ben"));
    await ann.mutation(api.reviews.rate, { recipeId: fork, stars: 2 });
    await ann.mutation(api.reviews.rate, { recipeId: fork, stars: 4 });
    await ben.mutation(api.reviews.rate, { recipeId: fork, stars: 5 });

    const page = await t.query(api.site.recipe, { recipeId: fork });
    expect(page?.rating).toEqual({ average: 4.5, count: 2 });
    const original = await t.query(api.site.recipe, { recipeId: dish });
    expect(original?.rating).toBeNull();
    expect(await ann.query(api.reviews.mine, { recipeId: fork })).toEqual({
      stars: 4,
    });
    expect(await t.query(api.reviews.mine, { recipeId: fork })).toBeNull();
  });

  it("need an account, a published recipe and 1 to 5 whole stars", async () => {
    const t = setup();
    const recipeId = await add(t);
    const draft = await add(t, { visibility: "draft" });
    const ann = t.withIdentity(visitor("user_ann"));
    await expect(
      t.mutation(api.reviews.rate, { recipeId, stars: 5 }),
    ).rejects.toThrow("sign in");
    await expect(
      ann.mutation(api.reviews.rate, { recipeId: draft, stars: 5 }),
    ).rejects.toThrow("no longer published");
    for (const stars of [0, 6, 2.5, NaN]) {
      await expect(
        ann.mutation(api.reviews.rate, { recipeId, stars }),
      ).rejects.toThrow("1 to 5");
    }
  });
});

describe("comments", () => {
  const comment = { text: "Sehr gut" };

  it("are public without the author's account", async () => {
    const t = setup();
    const recipeId = await add(t);
    const ann = t.withIdentity(visitor("user_ann"));
    await ann.mutation(api.reviews.addComment, { recipeId, ...comment });
    const { page: list } = await t.query(api.reviews.comments, {
      recipeId,
      paginationOpts: page,
    });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ ...comment, canDelete: false });
    expect(list[0].name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    expect(JSON.stringify(list)).not.toMatch(/user_ann|example\.com/);
  });

  it("disappear when the recipe is no longer published", async () => {
    const t = setup();
    const recipeId = await add(t);
    const ann = t.withIdentity(visitor("user_ann"));
    await ann.mutation(api.reviews.addComment, { recipeId, ...comment });
    await t.run((ctx) =>
      ctx.db.patch("recipes", recipeId, { visibility: "draft" }),
    );
    const { page: list } = await ann.query(api.reviews.comments, {
      recipeId,
      paginationOpts: page,
    });
    expect(list).toEqual([]);
  });

  it("are limited in length and need an account", async () => {
    const t = setup();
    const recipeId = await add(t);
    const ann = t.withIdentity(visitor("user_ann"));
    const post = (text: string) =>
      ann.mutation(api.reviews.addComment, { recipeId, text });
    await expect(post("x".repeat(COMMENT_LENGTH + 1))).rejects.toThrow(
      "at most",
    );
    await expect(post("  ")).rejects.toThrow("Write a comment");
    await expect(
      t.mutation(api.reviews.addComment, { recipeId, ...comment }),
    ).rejects.toThrow("sign in");
  });

  it("are limited per visitor", async () => {
    const t = setup();
    const recipeId = await add(t);
    const ann = t.withIdentity(visitor("user_ann"));
    const ben = t.withIdentity(visitor("user_ben"));
    const post = (who: typeof ann) =>
      who.mutation(api.reviews.addComment, { recipeId, ...comment });
    for (let n = 0; n < 3; n++) await post(ann);
    await expect(post(ann)).rejects.toThrow("Try again in");
    await post(ben);
  });

  it("can be deleted by their author and the owner only", async () => {
    const t = setup();
    const recipeId = await add(t);
    const ann = t.withIdentity(visitor("user_ann"));
    const ben = t.withIdentity(visitor("user_ben"));
    const owner = t.withIdentity(visitor("user_owner"));
    await ann.mutation(api.reviews.addComment, { recipeId, ...comment });
    await ann.mutation(api.reviews.addComment, { recipeId, ...comment });
    const list = async (who: typeof ann) =>
      (
        await who.query(api.reviews.comments, {
          recipeId,
          paginationOpts: page,
        })
      ).page;
    const [first, second] = await list(ann);
    expect(first.canDelete).toBe(true);
    expect((await list(ben))[0].canDelete).toBe(false);
    expect((await list(owner))[0].canDelete).toBe(true);

    const remove = (who: typeof ann, commentId: Id<"comments">) =>
      who.mutation(api.reviews.removeComment, { commentId });
    await expect(remove(ben, first._id)).rejects.toThrow("your own");
    await remove(ann, first._id);
    await remove(owner, second._id);
    expect(await list(ann)).toEqual([]);
  });

  it("have no owner when none is configured", async () => {
    vi.stubEnv("OWNER_WORKOS_USER_ID", "");
    const t = setup();
    const recipeId = await add(t);
    const ann = t.withIdentity(visitor("user_ann"));
    await ann.mutation(api.reviews.addComment, { recipeId, ...comment });
    const nobody = t.withIdentity(visitor(""));
    const { page: list } = await nobody.query(api.reviews.comments, {
      recipeId,
      paginationOpts: page,
    });
    expect(list[0].canDelete).toBe(false);
  });
});

describe("accounts", () => {
  const comments = async (t: Test, recipeId: Id<"recipes">) =>
    (await t.query(api.reviews.comments, { recipeId, paginationOpts: page }))
      .page;

  it("start with a made-up name that renaming changes everywhere", async () => {
    const t = setup();
    const recipeId = await add(t);
    const ann = t.withIdentity(visitor("user_ann"));
    await ann.mutation(api.accounts.join, {});
    const before = await ann.query(api.accounts.me, {});
    expect(before?.name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    await ann.mutation(api.reviews.addComment, { recipeId, text: "Gut" });
    await ann.mutation(api.accounts.update, { name: " Ann ", language: "de" });
    expect(await ann.query(api.accounts.me, {})).toEqual({
      name: "Ann",
      language: "de",
      canDelete: true,
    });
    expect((await comments(t, recipeId))[0].name).toBe("Ann");
    for (const name of [" ", "x".repeat(NAME_LENGTH + 1)]) {
      await expect(ann.mutation(api.accounts.update, { name })).rejects.toThrow(
        "characters",
      );
    }
    await expect(t.mutation(api.accounts.join, {})).rejects.toThrow("sign in");
  });

  it("leave ratings and comments under a new id when deleted", async () => {
    const t = setup();
    const recipeId = await add(t);
    const ann = t.withIdentity(visitor("user_ann"));
    await ann.mutation(api.accounts.update, { name: "Ann" });
    await ann.mutation(api.reviews.rate, { recipeId, stars: 4 });
    await ann.mutation(api.reviews.addComment, { recipeId, text: "Gut" });
    vi.stubEnv("WORKOS_API_KEY", "sk_test");
    const fetch = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetch);

    await ann.action(api.accounts.remove, {});

    expect(fetch).toHaveBeenCalledOnce();
    const stored = await t.run(async (ctx) => [
      ...(await ctx.db.query("comments").collect()),
      ...(await ctx.db.query("ratings").collect()),
    ]);
    expect(stored).toHaveLength(2);
    expect(stored[0].author).toMatch(/^deleted:/);
    expect(stored[1].author).toBe(stored[0].author);
    expect((await comments(t, recipeId))[0].name).not.toBe("Ann");
    const recipe = await t.query(api.site.recipe, { recipeId });
    expect(recipe?.rating).toEqual({ average: 4, count: 1 });
    // The token of the deleted account is still valid for a moment.
    await expect(
      ann.mutation(api.reviews.addComment, { recipeId, text: "Gut" }),
    ).rejects.toThrow("deleted");
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await t.run((ctx) => ctx.db.query("profiles").collect())).toEqual(
      [],
    );
    vi.unstubAllGlobals();
  });

  it("are deleted on a second attempt after the first broke off", async () => {
    const t = setup();
    const recipeId = await add(t);
    const ann = t.withIdentity(visitor("user_ann"));
    await ann.mutation(api.accounts.update, { name: "Ann" });
    await ann.mutation(api.reviews.addComment, { recipeId, text: "Gut" });
    vi.stubEnv("WORKOS_API_KEY", "sk_test");
    // WorkOS deletes the account, but its answer gets lost.
    vi.stubGlobal("fetch", async () => {
      throw new Error("connection lost");
    });
    await expect(ann.action(api.accounts.remove, {})).rejects.toThrow();
    expect((await comments(t, recipeId))[0].name).toBe("Ann");

    vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
    await ann.action(api.accounts.remove, {});
    expect((await comments(t, recipeId))[0].name).not.toBe("Ann");
    expect(await ann.query(api.accounts.me, {})).toBeNull();
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    vi.unstubAllGlobals();
  });

  it("are kept when WorkOS refuses, and the owner's always", async () => {
    const t = setup();
    const ann = t.withIdentity(visitor("user_ann"));
    const owner = t.withIdentity(visitor("user_owner"));
    await ann.mutation(api.accounts.join, {});
    vi.stubEnv("WORKOS_API_KEY", "sk_test");
    vi.spyOn(console, "error").mockImplementation(() => {});
    // A refusal repeats, it is no sign that the account is gone.
    for (const status of [404, 404, 500]) {
      vi.stubGlobal("fetch", async () => new Response(null, { status }));
      await expect(ann.action(api.accounts.remove, {})).rejects.toThrow(
        "could not be deleted",
      );
    }
    await expect(owner.action(api.accounts.remove, {})).rejects.toThrow(
      "owner",
    );
    expect(await ann.query(api.accounts.me, {})).not.toBeNull();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});
