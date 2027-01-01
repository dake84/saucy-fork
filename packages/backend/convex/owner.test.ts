// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.*s");
const setup = () => {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
};

const recipe = {
  title: "Tomato soup",
  servings: 2,
  ingredients: [{ name: "Tomatoes", amount: "400 g" }],
  steps: [{ text: "Cook it.", uses: ["Tomatoes"] }],
};
const reading = {
  portions: null,
  cookingDays: [],
  vegetarian: false,
  points: [],
};

async function seeded() {
  const t = setup();
  const recipeId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("recipes", {
      ...recipe,
      owner: "owner",
      tags: [],
      visibility: "draft",
    });
    await ctx.db.insert("talks", {
      owner: "owner",
      recipeId: id,
      lines: [{ role: "user", text: "Something with tomatoes" }],
    });
    await ctx.db.insert("households", {
      owner: "owner",
      about: "Two of us",
      reading,
      showName: false,
    });
    return id;
  });
  return { t, recipeId };
}

const asOwner = (t: ReturnType<typeof setup>) =>
  t.withIdentity({ subject: "user_owner" });

const ask = (t: Pick<ReturnType<typeof setup>, "query">, recipeId: string) =>
  Promise.all([
    t.query(api.owner.dishes, {}),
    t.query(api.owner.recipe, { recipeId }),
    t.query(api.owner.details, { recipeId }),
    t.query(api.owner.household, {}),
  ]);

beforeEach(() => vi.stubEnv("OWNER_WORKOS_USER_ID", "user_owner"));
afterEach(() => vi.unstubAllEnvs());

describe("the owner's queries", () => {
  it("answer the owner, drafts and private data included", async () => {
    const { t, recipeId } = await seeded();
    const [dishes, found, details, household] = await ask(asOwner(t), recipeId);
    expect(dishes!.dishes.map((dish) => dish.title)).toEqual(["Tomato soup"]);
    expect(found!.recipe).toMatchObject({ title: "Tomato soup" });
    expect(details!.details).toMatchObject({
      isPublic: false,
      takesPhoto: true,
      talk: [{ role: "user", text: "Something with tomatoes" }],
    });
    expect(household!.settings!.about).toBe("Two of us");
  });

  it("give nothing to anonymous and to other accounts", async () => {
    const { t, recipeId } = await seeded();
    const nothing = [null, null, null, null];
    expect(await ask(t, recipeId)).toEqual(nothing);
    const other = t.withIdentity({ subject: "user_other" });
    expect(await ask(other, recipeId)).toEqual(nothing);
  });

  it("give nothing while no owner is set", async () => {
    const { t, recipeId } = await seeded();
    vi.stubEnv("OWNER_WORKOS_USER_ID", "");
    expect(await ask(t.withIdentity({ subject: "" }), recipeId)).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  it("find nothing for an id that is too long or of no recipe", async () => {
    const { t } = await seeded();
    for (const recipeId of ["x".repeat(10_000), "nonsense", ""]) {
      const owner = asOwner(t);
      expect(await owner.query(api.owner.recipe, { recipeId })).toEqual({
        recipe: null,
      });
      expect(await owner.query(api.owner.details, { recipeId })).toEqual({
        details: null,
      });
    }
  });

  it("show what was saved since, and no more than 150 dishes", async () => {
    const { t } = await seeded();
    await t.mutation(internal.household.save, {
      about: "Three of us",
      reading,
      showName: false,
    });
    await t.run(async (ctx) => {
      for (let i = 0; i < 160; i++) {
        await ctx.db.insert("recipes", {
          ...recipe,
          title: `Soup ${i}`,
          owner: "owner",
          tags: [],
          visibility: "public",
        });
      }
    });
    const owner = asOwner(t);
    const household = await owner.query(api.owner.household, {});
    expect(household!.settings!.about).toBe("Three of us");
    const dishes = await owner.query(api.owner.dishes, {});
    expect(dishes!.dishes).toHaveLength(150);
  });
});
