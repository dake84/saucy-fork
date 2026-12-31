// @vitest-environment node
/// <reference types="vite/client" />
/** Copying published recipes between two deployments, with `copyRecipes.mjs`. */
import { convexTest, type TestConvex } from "convex-test";
import { makeFunctionReference } from "convex/server";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copyRecipes, report } from "../copyRecipes.mjs";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  EDITED,
  files,
  load,
  noteOf,
  phonePhoto,
  upload,
  withPhoto,
} from "./photos.test-helpers";
import schema from "./schema";

const modules = import.meta.glob("./**/*.*s");

type Test = TestConvex<typeof schema>;
let source: Test;
let target: Test;
beforeEach(async () => {
  vi.stubEnv("R2_ENDPOINT", "");
  source = convexTest(schema, modules);
  target = convexTest(schema, modules);
  // convex-test counts ids up from the same start in every instance. Real
  // deployments never share one, so the target starts further on.
  await target.run(async (ctx) => {
    for (let i = 0; i < 50; i++) {
      const id = await ctx.db.insert("recipes", recipe("Gone"));
      await ctx.db.delete("recipes", id);
    }
  });
});

const of = (deployment: string) => (deployment === "from" ? source : target);

/** Calls the function by its name, as the Convex CLI does. */
async function run(
  deployment: string,
  name: string,
  args: Record<string, unknown>,
) {
  const t = of(deployment);
  if (name === "recipes:generateImageUploadUrl") return "https://upload.test";
  if (name === "dishImages:attach") {
    return await t.action(makeFunctionReference<"action">(name), args);
  }
  return name === "recipeCopy:save"
    ? await t.mutation(makeFunctionReference<"mutation">(name), args)
    : await t.query(makeFunctionReference<"query">(name), args);
}

/** Every file the script loads, so that a test can tell what left the source. */
let downloaded: string[] = [];

/** Serves the source's files and takes uploads into the target. */
const fakeFetch = async (url: string | URL | Request, init?: RequestInit) => {
  const address = url as string;
  if (init?.method === "POST") {
    const storageId = await target.run((ctx) =>
      ctx.storage.store(init.body as Blob),
    );
    return Response.json({ storageId });
  }
  downloaded.push(address);
  const blob = await source.run(async (ctx) => {
    for (const { _id } of await ctx.db.system.query("_storage").collect()) {
      if ((await ctx.storage.getUrl(_id)) === address) {
        return await (await ctx.storage.get(_id))!.arrayBuffer();
      }
    }
    return null;
  });
  return blob
    ? new Response(blob, { headers: { "Content-Type": "image/webp" } })
    : new Response(null, { status: 404 });
};

const copy = (confirm = true) =>
  copyRecipes({ from: "from", to: "to", confirm, run, fetch: fakeFetch });

const recipe = (title: string, parentId?: Id<"recipes">) => ({
  owner: "owner",
  title,
  servings: 2,
  ingredients: [{ name: "leek", amount: "1" }],
  steps: [
    { text: "Cook.", uses: ["leek"], timer: { label: "soup", minutes: 20 } },
  ],
  tags: ["soup"],
  visibility: "public" as const,
  ...(parentId ? { parentId } : {}),
});

const insert = (
  t: Test,
  title: string,
  extra: Partial<ReturnType<typeof recipe>> & { parentId?: Id<"recipes"> } = {},
) => t.run((ctx) => ctx.db.insert("recipes", { ...recipe(title), ...extra }));

const recipes = (t: Test) => t.run((ctx) => ctx.db.query("recipes").collect());
const byTitle = async (t: Test, title: string) =>
  (await recipes(t)).find((found) => found.title === title)!;

const PRIVATE_TABLES = [
  "cookings",
  "notes",
  "talks",
  "households",
  "transcripts",
  "ratings",
  "profiles",
  "comments",
] as const;

describe("copying recipes", () => {
  it("takes published recipes and the listed fields only", async () => {
    await source.action(async (ctx) => {
      await ctx.runMutation(internal.ingredients.importRecipes, {
        ingredients: [
          {
            name: "Leek",
            category: "vegetable",
            pantry: false,
            names: { de: "Lauch" },
          },
        ],
        recipes: [
          {
            title: "Soup",
            servings: 2,
            tags: ["soup"],
            visibility: "public",
            language: "en",
            translations: {
              de: {
                title: "Suppe",
                ingredients: [{ name: "Lauch", amount: "1" }],
                steps: [{ text: "Kochen.", uses: ["Lauch"] }],
              },
            },
            ingredients: [{ name: "Leek", amount: "1", role: "main" }],
            steps: [
              {
                text: "Cook.",
                uses: ["Leek"],
                timer: { label: "soup", minutes: 20 },
              },
            ],
          },
        ],
      });
    });
    const soup = (await byTitle(source, "Soup"))._id;
    await insert(source, "Secret draft", { visibility: "draft" as never });
    await source.run(async (ctx) => {
      await ctx.db.patch("recipes", soup, {
        minutes: 25,
        ratings: { count: 1, sum: 5 },
      });
      const owner = "owner";
      const recipeId = soup;
      await ctx.db.insert("cookings", { owner, sessionId: "s", recipeId });
      await ctx.db.insert("notes", { owner, recipeId, text: "note" });
      await ctx.db.insert("talks", { owner, recipeId, lines: [] });
      await ctx.db.insert("households", {
        owner,
        about: "us",
        showName: true,
        reading: {
          portions: 2,
          cookingDays: [],
          vegetarian: false,
          points: [],
        },
      });
      await ctx.db.insert("transcripts", {
        owner,
        sessionId: "s",
        at: 1,
        role: "user",
        text: "next",
        outcome: "command",
      });
      await ctx.db.insert("ratings", { recipeId, author: "u", stars: 5 });
      await ctx.db.insert("profiles", { userId: "u", name: "Visitor" });
      await ctx.db.insert("comments", {
        recipeId,
        author: "u",
        name: "Visitor",
        text: "Nice",
      });
    });

    expect(await copy()).toMatchObject({ create: 1, update: 0 });

    const [copied, ...others] = await recipes(target);
    expect(others).toEqual([]);
    const { _id, _creationTime, ingredients, ...fields } = copied;
    const original = await load(source, soup);
    expect(fields).toEqual({
      owner: "owner",
      visibility: "public",
      copiedFrom: soup,
      title: "Soup",
      servings: 2,
      tags: ["soup"],
      minutes: 25,
      language: "en",
      translations: original.translations,
      steps: original.steps,
    });
    const [entity] = await target.run((ctx) =>
      ctx.db.query("ingredients").collect(),
    );
    expect(entity).toMatchObject({ name: "Leek", names: { de: "Lauch" } });
    expect(ingredients).toEqual([
      { name: "Leek", amount: "1", ingredientId: entity._id },
    ]);
    const links = await target.run((ctx) =>
      ctx.db.query("recipeIngredients").collect(),
    );
    expect(links).toMatchObject([
      { recipeId: _id, ingredientId: entity._id, role: "main" },
    ]);
    for (const table of PRIVATE_TABLES) {
      expect(await target.run((ctx) => ctx.db.query(table).collect())).toEqual(
        [],
      );
    }
  });

  it("updates on a second run and keeps versions with their dish", async () => {
    const soup = await insert(source, "Soup");
    await insert(source, "Hot soup", { parentId: soup });
    await insert(source, "Stew");
    expect(await copy()).toMatchObject({ create: 3 });
    expect(await copy()).toMatchObject({
      create: 0,
      update: 0,
      unchanged: 3,
    });

    await source.run((ctx) => ctx.db.patch("recipes", soup, { servings: 4 }));
    expect(await copy()).toMatchObject({
      create: 0,
      update: 1,
      unchanged: 2,
    });
    expect(await recipes(target)).toHaveLength(3);
    const dish = await byTitle(target, "Soup");
    expect(dish.servings).toBe(4);
    expect((await byTitle(target, "Hot soup")).parentId).toBe(dish._id);
    expect((await byTitle(target, "Stew")).parentId).toBeUndefined();
  });

  it("keeps versions of an unpublished original together", async () => {
    const hidden = await insert(source, "Hidden", {
      visibility: "draft" as never,
    });
    await insert(source, "First", { parentId: hidden });
    await insert(source, "Second", { parentId: hidden });
    await copy();
    const first = await byTitle(target, "First");
    expect(first.parentId).toBeUndefined();
    expect((await byTitle(target, "Second")).parentId).toBe(first._id);

    // The original is published later: the versions move under it.
    await source.run((ctx) =>
      ctx.db.patch("recipes", hidden, { visibility: "public" }),
    );
    expect(await copy()).toMatchObject({ create: 1, update: 2 });
    const dish = await byTitle(target, "Hidden");
    expect((await byTitle(target, "First")).parentId).toBe(dish._id);
    expect((await byTitle(target, "Second")).parentId).toBe(dish._id);
    expect(await recipes(target)).toHaveLength(3);
  });

  it("counts the same with and without confirmation", async () => {
    // One entry of the ingredient database in three recipes.
    await source.mutation(internal.ingredients.importRecipes, {
      ingredients: [{ name: "Leek", category: "vegetable", pantry: false }],
      recipes: ["Soup", "Stew", "Pie"].map((title) => ({
        title,
        servings: 2,
        tags: [],
        visibility: "public" as const,
        ingredients: [{ name: "Leek", amount: "1" }],
        steps: [{ text: "Cook.", uses: ["Leek"] }],
      })),
    });
    // A dish with two versions.
    const dish = await insert(source, "Dish");
    await insert(source, "First", { parentId: dish });
    await insert(source, "Second", { parentId: dish });
    await copy();

    await source.run(async (ctx) => {
      const [entity] = await ctx.db.query("ingredients").collect();
      await ctx.db.patch("ingredients", entity._id, { pantry: true });
      await ctx.db.patch("recipes", dish, { visibility: "draft" });
    });
    const planned = await copy(false);
    expect(planned).toMatchObject({ create: 0, update: 5, unchanged: 0 });
    expect(await copy()).toEqual(planned);
    expect((await byTitle(target, "Second")).parentId).toBe(
      (await byTitle(target, "First"))._id,
    );
    expect(await copy()).toMatchObject({ update: 0 });
  });

  it("does not duplicate what is copied back where it came from", async () => {
    const soup = await insert(source, "Soup");
    await copy();
    const back = await copyRecipes({
      from: "to",
      to: "from",
      confirm: true,
      run,
      fetch: fakeFetch,
    });
    expect(back).toMatchObject({ create: 0, unchanged: 1 });
    expect((await recipes(source)).map(({ _id }) => _id)).toEqual([soup]);
  });

  it("leaves a recipe unpublished that was unpublished at the target", async () => {
    await insert(source, "Soup");
    await copy();
    const { _id } = await byTitle(target, "Soup");
    await target.run((ctx) =>
      ctx.db.patch("recipes", _id, { visibility: "draft" }),
    );
    await copy();
    expect((await load(target, _id)).visibility).toBe("draft");
  });

  it("copies the shown photo with its AI mark, not the private files", async () => {
    downloaded = [];
    const { recipeId } = await withPhoto(source);
    const original = await load(source, recipeId);
    expect(await copy()).toMatchObject({ create: 1, add: 1, failed: 0 });

    const widest = original.imageVariants!.at(-1)!;
    expect(downloaded).toEqual([
      await source.run((ctx) => ctx.storage.getUrl(widest.id)),
    ]);
    const [copied] = await recipes(target);
    expect(copied.imageIsAi).toBe(true);
    expect(copied.imageSourceId).toBeUndefined();
    expect(copied.imageVariants!.map(({ width }) => width)).toEqual(
      original.imageVariants!.map(({ width }) => width),
    );
    const noted = async () => {
      const shown = (await load(target, copied._id)).imageVariants!;
      for (const { id } of shown) {
        const bytes = await target.run(async (ctx) =>
          (await ctx.storage.get(id))!.arrayBuffer(),
        );
        expect(await noteOf(new Uint8Array(bytes))).toEqual(EDITED);
        expect((await sharp(bytes).metadata()).format).toBe("webp");
      }
    };
    await noted();
    // The mark stays "edited" without the cook's photo being there.
    await target.action(internal.dishImages.addAiNotes, {});
    await noted();

    expect(await copy()).toMatchObject({ unchanged: 1, add: 0, replace: 0 });
    expect((await load(target, copied._id)).imageVariants).toEqual(
      copied.imageVariants,
    );
  });

  it("replaces a copied photo, but not one that was made at the target", async () => {
    const { recipeId } = await withPhoto(source);
    await copy();
    const { _id, imageId } = (await recipes(target))[0];

    // A new photo at the source.
    await source.action(internal.dishImages.attach, {
      recipeId,
      imageId: await upload(source, await phonePhoto(800, 800)),
      isAi: false,
    });
    expect(await copy()).toMatchObject({ replace: 1 });
    expect((await load(target, _id)).imageId).not.toBe(imageId);

    // A photo made at the target, then another one at the source.
    await target.action(internal.dishImages.attach, {
      recipeId: _id,
      imageId: await upload(target, await phonePhoto(700, 700)),
      isAi: false,
    });
    const own = (await load(target, _id)).imageId;
    await source.action(internal.dishImages.attach, {
      recipeId,
      imageId: await upload(source, await phonePhoto(600, 600)),
      isAi: false,
    });
    expect(await copy()).toMatchObject({ add: 0, replace: 0 });
    expect((await load(target, _id)).imageId).toBe(own);
  });

  it("changes nothing without confirmation and only counts", async () => {
    await withPhoto(source);
    await insert(source, "Stew");
    const counts = await copy(false);
    expect(counts).toMatchObject({ create: 2, update: 0, add: 1 });
    expect(await recipes(target)).toEqual([]);
    expect(await files(target)).toEqual([]);
    expect(report(counts)).toBe(
      "Recipes: 2 to create, 0 to update, 0 unchanged.\n" +
        "Photos: 1 to add, 0 to replace.\n" +
        "Nothing was changed. Add --confirm to copy.",
    );
  });
});
