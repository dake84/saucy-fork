// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { CookRecipe } from "./cooking";
import schema from "./schema";

const modules = import.meta.glob("./**/*.*s");

const soup: CookRecipe = {
  title: "Suppe",
  servings: 2,
  ingredients: [{ name: "Salz", amount: "1 TL" }],
  steps: [{ text: "Kochen.", uses: ["Salz"] }],
};
const salty: CookRecipe = {
  ...soup,
  ingredients: [{ name: "Salz", amount: "2 TL" }],
};
const stew: CookRecipe = { ...soup, title: "Eintopf" };

describe("saving a cooking again", () => {
  const setup = async () => {
    const t = convexTest(schema, modules);
    const recipeId = await t.run((ctx) =>
      ctx.db.insert("recipes", {
        ...soup,
        owner: "owner",
        tags: [],
        visibility: "public",
      }),
    );
    const save = (changed: {
      recipe?: CookRecipe;
      notes?: string[];
      draft?: CookRecipe | null;
    }) =>
      t.mutation(internal.cookings.record, {
        sessionId: "session-1",
        recipeId,
        recipe: salty,
        notes: [],
        draft: null,
        ...changed,
      });
    const stored = () =>
      t.run(async (ctx) => ({
        cookings: await ctx.db.query("cookings").collect(),
        notes: await ctx.db.query("notes").collect(),
        others: (await ctx.db.query("recipes").collect()).filter(
          ({ _id }) => _id !== recipeId,
        ),
      }));
    return { t, recipeId, save, stored };
  };

  it("stores nothing twice", async () => {
    const { save, stored } = await setup();
    const all = { notes: ["Weniger Salz"], draft: stew };
    await save(all);
    const first = await stored();
    await save(all);
    const { cookings, notes, others } = await stored();
    expect(cookings).toHaveLength(1);
    expect(notes).toHaveLength(1);
    expect(others).toEqual(first.others);
    expect(others).toHaveLength(2);
  });

  it("keeps what the cook changed since", async () => {
    const { recipeId, save, stored } = await setup();
    await save({ notes: ["Alt"] });
    const [version] = (await stored()).others;
    await save({ notes: ["Neu", "Mehr"], draft: stew });
    const { notes, others } = await stored();
    expect(notes.map(({ text }) => text)).toEqual(["Neu", "Mehr"]);
    expect(notes[0].recipeId).toBe(version._id);
    expect(others).toMatchObject([
      { _id: version._id, visibility: "public", parentId: recipeId },
      { title: "Eintopf", visibility: "public" },
    ]);
    await save({});
    expect((await stored()).others).toHaveLength(1);
  });

  it("unpublishes a version whose changes were taken back", async () => {
    const { t, recipeId, save, stored } = await setup();
    await save({});
    await save({ recipe: soup, notes: ["Wie gedruckt"] });
    const { cookings, notes, others } = await stored();
    expect(others).toMatchObject([{ visibility: "draft" }]);
    expect(cookings[0].recipeId).toBe(recipeId);
    expect(notes[0].recipeId).toBe(recipeId);
    // Publishing the old drafts does not bring it back.
    expect(await t.mutation(internal.kitchen.publishDrafts, {})).toBe(0);
  });

  it("keeps one talk with the version, the last one", async () => {
    vi.useFakeTimers();
    const { t, save, stored } = await setup();
    const say = (text: string, at: number) =>
      t.run((ctx) =>
        ctx.db.insert("transcripts", {
          owner: "owner",
          sessionId: "session-1",
          role: "user",
          outcome: "question",
          at,
          text,
        }),
      );
    await say("Mehr Salz?", 1);
    await save({});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    await say("Und Essig?", 2);
    await save({ notes: ["Essig"] });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    vi.useRealTimers();
    const talks = await t.run((ctx) => ctx.db.query("talks").collect());
    expect(talks).toHaveLength(1);
    expect(talks[0].recipeId).toBe((await stored()).others[0]._id);
    expect(talks[0].lines.map(({ text }) => text)).toEqual([
      "Mehr Salz?",
      "Und Essig?",
    ]);
  });
});
