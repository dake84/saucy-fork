// @vitest-environment node
/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  addRecipe,
  files,
  gptImageAnswers,
  load,
  phonePhoto,
  runClock,
  upload,
} from "./photos.test-helpers";
import schema from "./schema";

const modules = import.meta.glob("./**/*.*s");

const setup = () => {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
};
type Test = ReturnType<typeof setup>;

const dish = {
  title: "Leek soup",
  servings: 2,
  ingredients: [{ name: "leek", amount: "1" }],
  steps: [{ text: "Cook.", uses: ["leek"] }],
};

const save = (t: Test, recipe = dish) =>
  t.mutation(internal.kitchen.saveRecipe, { recipe, minutes: 10, talk: [] });

/** Runs what was scheduled, and what that schedules. */
const settle = (t: Test) =>
  runClock(
    () => t.finishAllScheduledFunctions(() => vi.advanceTimersByTime(1)),
    // The photo that arrives meanwhile takes a while to attach.
    100,
  );

/** The image service, replaced. `during` runs while it "paints". */
async function fakePainter(during?: () => Promise<unknown>) {
  const answer = gptImageAnswers(await phonePhoto(600, 600));
  /** Called once per picture that is asked for. */
  const painter = vi.fn(async () => {
    await during?.();
  });
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.includes("reapi.image-gen")) await painter();
    return await answer(url);
  });
  return painter;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("TREG_TOKEN", "token");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("saving a new dish", () => {
  it("makes one photo in the background, however often it is saved", async () => {
    const t = setup();
    const painter = await fakePainter();
    const recipeId = await save(t);
    // Saved at once, before anything was painted.
    expect(painter).not.toHaveBeenCalled();
    expect(await save(t)).toBe(recipeId);
    await settle(t);
    await save(t);
    await settle(t);

    expect(painter).toHaveBeenCalledTimes(1);
    const recipe = await load(t, recipeId);
    expect(recipe.imageIsAi).toBe(true);
    expect(recipe.photoClaimedAt).toBeUndefined();
    const image = await t.query(api.site.photo, { recipeId });
    expect(image?.isAi).toBe(true);
    expect(image?.sources.length).toBeGreaterThan(0);
  });

  it("makes none for a variant, which shows its original's", async () => {
    const t = setup();
    const painter = await fakePainter();
    const sourceId = await save(t);
    await settle(t);
    const variantId = (await t.mutation(internal.kitchen.saveVariant, {
      sourceId,
      recipe: { ...dish, title: "Spicy leek soup" },
      minutes: 10,
      talk: [],
    }))!;
    await settle(t);

    expect(painter).toHaveBeenCalledTimes(1);
    expect((await load(t, variantId)).imageVariants).toBeUndefined();
    const original = await t.query(api.site.photo, { recipeId: sourceId });
    expect(original).not.toBeNull();
    expect(await t.query(api.site.photo, { recipeId: variantId })).toEqual(
      original,
    );
    const page = await t.query(api.site.recipe, { recipeId: variantId });
    expect(page?.image).toEqual(original);
  });

  it("shows a variant nothing of a private original", async () => {
    const t = setup();
    await fakePainter();
    const sourceId = await save(t);
    await settle(t);
    const variantId = (await t.mutation(internal.kitchen.saveVariant, {
      sourceId,
      recipe: { ...dish, title: "Spicy leek soup" },
      minutes: 10,
      talk: [],
    }))!;
    await t.run((ctx) =>
      ctx.db.patch("recipes", sourceId, { visibility: "draft" }),
    );
    expect(await t.query(api.site.photo, { recipeId: variantId })).toBeNull();
    expect(await t.query(api.site.photo, { recipeId: sourceId })).toBeNull();
  });

  it("makes one for the dish saved while closing a cooking", async () => {
    const t = setup();
    const painter = await fakePainter();
    const recipeId = await addRecipe(t);
    const record = () =>
      t.mutation(internal.cookings.record, {
        sessionId: "one",
        recipeId,
        recipe: {
          title: "Soup",
          servings: 2,
          ingredients: [{ name: "leek", amount: "1" }],
          steps: [{ text: "Cook.", uses: ["leek"] }],
        },
        notes: [],
        draft: { ...dish, title: "Leek pie" },
      });
    await record();
    await record();
    await settle(t);
    expect(painter).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the service answers with an error", "token", 500],
    ["the token is missing", "", 0],
  ])("keeps the recipe when %s", async (_, token, status) => {
    vi.stubEnv("TREG_TOKEN", token);
    const painter = vi.fn(async () => new Response("no", { status }));
    vi.stubGlobal("fetch", painter);
    const t = setup();
    const recipeId = await save(t);
    await settle(t);

    expect(painter).toHaveBeenCalledTimes(token ? 1 : 0);
    const recipe = await load(t, recipeId);
    expect(recipe.title).toBe(dish.title);
    expect(recipe.photoClaimedAt).toBeUndefined();
    expect(await files(t)).toEqual([]);
  });

  it("stops at the daily limit, and still saves", async () => {
    const t = setup();
    const painter = await fakePainter();
    for (let i = 0; i < 12; i++) {
      await save(t, { ...dish, title: `Soup ${i}` });
    }
    await settle(t);
    expect(painter).toHaveBeenCalledTimes(10);
  });
});

describe("what happens while the photo is painted", () => {
  it("keeps a photo that arrived, and no file of the other", async () => {
    const t = setup();
    const saved = {} as { id: Id<"recipes"> };
    let own: Id<"_storage">[] = [];
    await fakePainter(async () => {
      await t.action(internal.dishImages.attach, {
        recipeId: saved.id,
        imageId: await upload(t, await phonePhoto()),
        isAi: false,
      });
      own = await files(t);
    });
    saved.id = await save(t);
    await settle(t);

    expect((await load(t, saved.id)).imageIsAi).toBe(false);
    expect(own.length).toBeGreaterThan(0);
    expect(await files(t)).toEqual(own);
  });

  it("leaves no file of a recipe that was deleted", async () => {
    const t = setup();
    const saved = {} as { id: Id<"recipes"> };
    const painter = await fakePainter(() =>
      t.mutation(internal.kitchen.remove, { recipeId: saved.id }),
    );
    saved.id = await save(t);
    await settle(t);

    expect(painter).toHaveBeenCalledTimes(1);
    expect(await files(t)).toEqual([]);
  });
});

describe("the photos of older recipes", () => {
  const generate = (t: Test, args: { dryRun?: boolean; limit?: number } = {}) =>
    runClock(() => t.action(internal.dishPhoto.generateMissing, args));

  it("counts first, then makes one each, within the limit", async () => {
    const t = setup();
    const painter = await fakePainter();
    const first = await addRecipe(t);
    await addRecipe(t);
    // A variant shows the photo of its original.
    await t.run(async (ctx) => {
      const { _id, _creationTime, ...copy } = (await ctx.db.get(
        "recipes",
        first,
      ))!;
      await ctx.db.insert("recipes", { ...copy, parentId: _id });
      void _creationTime;
    });

    expect(await generate(t, { dryRun: true })).toEqual({
      missing: 2,
      generated: 0,
      failed: 0,
    });
    expect(painter).not.toHaveBeenCalled();
    expect(await generate(t, { limit: 1 })).toMatchObject({ generated: 1 });
    expect(await generate(t)).toEqual({ missing: 1, generated: 1, failed: 0 });
    expect(await generate(t)).toEqual({ missing: 0, generated: 0, failed: 0 });
    expect(painter).toHaveBeenCalledTimes(2);
  });

  it("does nothing without the token", async () => {
    vi.stubEnv("TREG_TOKEN", "");
    const t = setup();
    const painter = await fakePainter();
    await addRecipe(t);
    expect(await generate(t)).toEqual({ missing: 1, generated: 0, failed: 0 });
    expect(painter).not.toHaveBeenCalled();
  });
});

describe("generateMissing, run again", () => {
  const generate = (t: Test, limit?: number) =>
    runClock(() => t.action(internal.dishPhoto.generateMissing, { limit }));

  it("tries the recipes the service refused last", async () => {
    const t = setup();
    const refused = await addRecipe(t);
    const other = await addRecipe(t);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("blocked", { status: 400 })),
    );
    expect(await generate(t, 1)).toMatchObject({ failed: 1 });

    await fakePainter();
    expect(await generate(t, 1)).toMatchObject({ generated: 1 });
    expect((await load(t, other)).imageVariants).toBeDefined();
    expect((await load(t, refused)).imageVariants).toBeUndefined();
    // Still tried, once the others have theirs.
    expect(await generate(t, 1)).toMatchObject({ generated: 1 });
  });

  it("makes one for a variant whose original is private", async () => {
    const t = setup();
    await fakePainter();
    const original = await addRecipe(t);
    const variant = await addRecipe(t);
    await t.run(async (ctx) => {
      await ctx.db.patch("recipes", original, { visibility: "draft" });
      await ctx.db.patch("recipes", variant, { parentId: original });
    });
    expect(await generate(t)).toEqual({ missing: 1, generated: 1, failed: 0 });
    expect(await t.query(api.site.photo, { recipeId: variant })).not.toBeNull();
  });
});
