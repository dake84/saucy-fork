// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import type { WithoutSystemFields } from "convex/server";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { CLAUDE_MODEL, REFUSAL_SENTENCE } from "./model";
import { nextCookingIn } from "./plan";
import { MAX_PHOTO_BYTES } from "./planning";
import schema from "./schema";

// What Claude answers, one entry per request, and what it was asked.
const claude = vi.hoisted(() => ({
  answers: [] as { stop_reason: string; text: string }[],
  requests: [] as { system: string; messages: unknown }[],
}));
type Request = { system: string; messages: unknown };
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = {
      messages: {
        stream: (request: Request) => {
          claude.requests.push(request);
          const next = claude.answers.shift();
          let onText = (_: string) => {};
          return {
            on: (_: "text", listener: (delta: string) => void) => {
              onText = listener;
            },
            finalMessage: async () => {
              if (!next) throw new Error("No answer prepared");
              onText(next.text);
              return {
                stop_reason: next.stop_reason,
                content: [{ type: "text", text: next.text }],
              };
            },
          };
        },
      },
    };
  },
}));
const answer = (value: unknown, stop_reason = "end_turn") =>
  claude.answers.push({ stop_reason, text: JSON.stringify(value) });

const modules = import.meta.glob("./**/*.*s");
const setup = () => {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
};
type Test = ReturnType<typeof setup>;
type Recipe = WithoutSystemFields<Doc<"recipes">>;

const items = ["Tomaten"];
const recipe = {
  title: "Tomatensuppe",
  servings: 2,
  ingredients: [
    { name: "Tomaten", amount: "400 g" },
    { name: "Basilikum", amount: "1 Bund" },
  ],
  steps: [{ text: "Alles kochen.", uses: ["Tomaten", "Basilikum"] }],
};
const add = (t: Test, change: Partial<Recipe> = {}): Promise<Id<"recipes">> =>
  t.run((ctx) =>
    ctx.db.insert("recipes", {
      ...recipe,
      owner: "owner",
      tags: [],
      visibility: "draft",
      ...change,
    }),
  );
const cook = (
  t: Test,
  recipeId: Id<"recipes">,
  sessionId: string,
  notes: string[] = [],
) =>
  t.run(async (ctx) => {
    await ctx.db.insert("cookings", { owner: "owner", sessionId, recipeId });
    for (const text of notes) {
      await ctx.db.insert("notes", { owner: "owner", recipeId, text });
    }
  });

const post = (t: Test, path: string, body?: unknown) =>
  t.withIdentity({ subject: "user_owner" }).fetch(path, {
    method: "POST",
    body: JSON.stringify(body ?? null),
  });
/** Everything a visitor of the site can read about a recipe. */
const publicView = async (t: Test, recipeId: string) =>
  JSON.stringify([
    await t.query(api.site.cookbook, {}),
    await t.query(api.site.recipe, { recipeId }),
  ]);

const wanted = {
  items,
  buy: [] as string[],
  said: "",
  diet: "meat",
  meals: "one",
  portions: 2,
  useUp: false,
  today: "2026-12-31",
};
const asking = { ...wanted, text: null, shown: [] as string[], others: false };
const directed = {
  items,
  matches: [] as { dish: number; missing: string[] }[],
  directions: [{ title: "Curry", note: "mild", minutes: 30 }],
  decided: false,
  season: ["Lauch"],
  leftovers: [] as { name: string; from: string }[],
  enoughFor: 6,
  ideas: ["Mehr Säure"],
};
const curry = { title: "Curry", note: "mild" };
const reading = {
  portions: 3,
  cookingDays: [0, 3],
  vegetarian: false,
  points: ["Kein Koriander"],
};
const about = "Wir sind zu dritt, bitte kein Koriander.";
const household = { about, reading, showName: false };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OWNER_WORKOS_USER_ID", "user_owner");
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
  claude.answers.length = 0;
  claude.requests.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("own dishes", () => {
  it("shows each dish once, as the version cooked last with its notes", async () => {
    const t = setup();
    const soup = await add(t);
    const spicy = await add(t, { title: "Scharfe Suppe", parentId: soup });
    await add(t, { title: "Nie gekocht" });
    await cook(t, soup, "session-1", ["Mehr Salz"]);
    vi.advanceTimersByTime(60_000);
    await cook(t, spicy, "session-2", ["Weniger Chili", "Mehr Basilikum"]);

    const dishes = await t.query(internal.kitchen.dishes, {});
    expect(dishes.map(({ title }) => title)).toEqual([
      "Scharfe Suppe",
      "Nie gekocht",
    ]);
    expect(dishes[0].notes).toEqual(["Weniger Chili", "Mehr Basilikum"]);
    expect(dishes[0].timesCooked).toBe(2);
    expect(dishes[1]).toMatchObject({
      cookedAt: null,
      notes: [],
      timesCooked: 0,
    });
  });

  it("shows only the notes of the last evening that had some", async () => {
    const t = setup();
    const soup = await add(t);
    await cook(t, soup, "session-1", ["Alt"]);
    vi.advanceTimersByTime(60_000);
    await cook(t, soup, "session-2", ["Neu"]);
    vi.advanceTimersByTime(60_000);
    await cook(t, soup, "session-3");

    const [dish] = await t.query(internal.kitchen.dishes, {});
    expect(dish.notes).toEqual(["Neu"]);
  });

  it("leaves out what belongs to somebody else", async () => {
    const t = setup();
    await add(t, { owner: "other", visibility: "public" });
    expect(await t.query(internal.kitchen.dishes, {})).toEqual([]);
  });
});

describe("saving", () => {
  const talk = [
    { role: "user", text: "Bitte ohne Zwiebeln, Oma mag keine" },
    { role: "assistant", text: "Ohne Zwiebeln." },
  ];

  it("publishes a suggestion once, and never the talk about it", async () => {
    const t = setup();
    const first = await post(t, "/save", { minutes: 20, recipe, talk });
    const again = await post(t, "/save", { minutes: 20, recipe, talk });
    const { recipeId } = (await first.json()) as { recipeId: string };
    expect(await again.json()).toEqual({ recipeId });
    const stored = await t.run((ctx) => ctx.db.query("recipes").collect());
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ visibility: "public", minutes: 20 });

    const details = await post(t, "/details", { recipeId });
    expect(await details.json()).toEqual({
      takesPhoto: true,
      isPublic: true,
      talk,
      original: null,
      variants: [],
    });
    const seen = await publicView(t, recipeId);
    expect(seen).toContain("Tomatensuppe");
    expect(seen).not.toContain("Oma");
  });

  it.each([
    { minutes: 20, recipe: { title: "x" }, talk: [] },
    { minutes: 20, recipe },
    { minutes: 20, recipe, talk: [{ role: "system", text: "x" }] },
    { minutes: 20, recipe, talk: Array(81).fill(talk[0]) },
  ])("refuses a bad request (%#)", async (body) => {
    expect((await post(setup(), "/save", body)).status).toBe(400);
  });

  it("keeps questions and answers of a cooking with the new version", async () => {
    const t = setup();
    const soup = await add(t, { visibility: "public" });
    const sessionId = "session-1";
    const line = (at: number, outcome: string, role: string, text: string) => ({
      at,
      role,
      text,
      outcome,
    });
    await post(t, "/transcript", {
      sessionId,
      lines: [
        line(1, "question", "user", "Geht auch Minze?"),
        line(2, "answer", "assistant", "Ja, die Hälfte."),
        line(3, "ignored", "user", "Mach mal die Tür zu"),
        line(4, "command", "user", "weiter"),
      ],
    });
    const changed = {
      ...recipe,
      ingredients: [recipe.ingredients[0], { name: "Minze", amount: "½ Bund" }],
      steps: [{ text: "Alles kochen.", uses: ["Tomaten", "Minze"] }],
    };
    const done = { sessionId, recipeId: soup, notes: ["Salz!"], draft: null };
    await post(t, "/finish", { ...done, recipe: changed });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const version = await t.run((ctx) =>
      ctx.db.query("recipes").order("desc").first(),
    );
    expect(version).toMatchObject({ parentId: soup, visibility: "public" });
    const response = await post(t, "/details", { recipeId: version!._id });
    expect(await response.json()).toMatchObject({
      talk: [
        { role: "user", text: "Geht auch Minze?" },
        { role: "assistant", text: "Ja, die Hälfte." },
      ],
    });
    const seen = await publicView(t, version!._id);
    expect(seen).toContain("Minze");
    for (const secret of ["Hälfte", "Tür", "Salz!"]) {
      expect(seen).not.toContain(secret);
    }
  });

  it("publishes the drafts from before", async () => {
    const t = setup();
    const draft = await add(t);
    expect(await publicView(t, draft)).not.toContain("Tomatensuppe");
    expect(await t.mutation(internal.kitchen.publishDrafts, {})).toBe(1);
    expect(await publicView(t, draft)).toContain("Tomatensuppe");
  });
});

describe("variants", () => {
  const source = () => ({ visibility: "public" as const, language: "de" });
  const changed = {
    ...recipe,
    ingredients: [recipe.ingredients[0], { name: "Minze", amount: "½ Bund" }],
    steps: [{ text: "Alles kochen.", uses: ["Tomaten", "Minze"] }],
  };
  const talk = [{ role: "user", text: "Oma mag kein Basilikum" }];
  const save = async (t: Test, sourceId: string, next = changed) => {
    const response = await post(t, "/save-variant", {
      sourceId,
      recipe: next,
      minutes: 25,
      talk,
    });
    return ((await response.json()) as { recipeId: string }).recipeId;
  };
  const all = (t: Test) => t.run((ctx) => ctx.db.query("recipes").collect());
  const details = async (t: Test, recipeId: string) =>
    (await (await post(t, "/details", { recipeId })).json()) as {
      original: { recipeId: string } | null;
      variants: { recipeId: string; changes: object }[];
    };

  it("hands out an own recipe with wishes from Claude", async () => {
    const t = setup();
    const soup = await add(t, source());
    answer({ minutes: 35, ideas: ["Ohne Basilikum"] });
    const response = await post(t, "/adapt", { recipeId: soup });
    expect(await response.json()).toEqual({
      recipe,
      minutes: 35,
      ideas: ["Ohne Basilikum"],
    });
    // The stored time wins over Claude's guess.
    const timed = await add(t, { ...source(), minutes: 20 });
    answer({ minutes: 35, ideas: [] });
    const again = await post(t, "/adapt", { recipeId: timed });
    expect(await again.json()).toMatchObject({ minutes: 20 });
    expect(await all(t)).toHaveLength(2);
  });

  it("saves a variant once and leaves the original as it was", async () => {
    const t = setup();
    const soup = await add(t, { ...source(), tags: ["soup"] });
    const before = await all(t);
    const variant = await save(t, soup);
    expect(await save(t, soup)).toBe(variant);
    const [original, stored, ...more] = await all(t);
    expect(more).toEqual([]);
    expect(original).toEqual(before[0]);
    expect(stored).toMatchObject({
      _id: variant,
      parentId: soup,
      visibility: "public",
      minutes: 25,
      language: "de",
      tags: ["soup"],
    });
    expect(await publicView(t, variant)).not.toContain("Oma");
  });

  it("makes no variant out of an unchanged recipe", async () => {
    const t = setup();
    const soup = await add(t, source());
    expect(await save(t, soup, recipe)).toBe(soup);
    expect(await all(t)).toHaveLength(1);
  });

  it("makes no copy of the original out of a variant changed back", async () => {
    const t = setup();
    const soup = await add(t, source());
    const variant = await save(t, soup);
    expect(await save(t, variant, recipe)).toBe(soup);
    expect(await all(t)).toHaveLength(2);
  });

  it("hangs the variant of a variant on the original", async () => {
    const t = setup();
    const soup = await add(t, source());
    const first = await save(t, soup);
    const second = await save(t, first, { ...changed, servings: 4 });
    expect((await all(t)).map(({ parentId }) => parentId)).toEqual([
      undefined,
      soup,
      soup,
    ]);
    const onOriginal = await details(t, soup);
    expect(onOriginal.original).toBeNull();
    expect(onOriginal.variants.map(({ recipeId }) => recipeId)).toEqual([
      second,
      first,
    ]);
    expect(onOriginal.variants[1].changes).toEqual({
      ingredients: [
        { kind: "added", name: "Minze", amount: "½ Bund", was: null },
        { kind: "removed", name: "Basilikum", amount: "1 Bund", was: null },
      ],
      steps: 1,
    });
    const onVariant = await details(t, first);
    expect(onVariant.original).toMatchObject({ recipeId: soup });
    expect(onVariant.variants.map(({ recipeId }) => recipeId)).toEqual([
      second,
    ]);
  });

  it("lists no version whose changes were taken back", async () => {
    const t = setup();
    const soup = await add(t, source());
    await add(t, { parentId: soup });
    expect((await details(t, soup)).variants).toEqual([]);
  });

  it("adapts nothing of others and nothing for strangers", async () => {
    const t = setup();
    const theirs = await add(t, { owner: "other", visibility: "public" });
    const body = { sourceId: theirs, recipe: changed, minutes: 25, talk };
    expect((await post(t, "/save-variant", body)).status).toBe(404);
    expect((await post(t, "/adapt", { recipeId: theirs })).status).toBe(404);
    const stranger = t.withIdentity({ subject: "user_stranger" });
    const ask = (path: string, sent: unknown) =>
      stranger.fetch(path, { method: "POST", body: JSON.stringify(sent) });
    const save = await ask("/save-variant", { ...body, recipeId: theirs });
    expect(save.status).toBe(403);
    // Anyone may adapt a published dish, but not a recipe of somebody else.
    expect((await ask("/adapt", { recipeId: theirs })).status).toBe(404);
    expect(claude.requests).toHaveLength(0);
    expect(await all(t)).toHaveLength(1);
  });

  it.each([
    { recipe: changed, minutes: 25, talk },
    { sourceId: "a b", recipe: changed, minutes: 25, talk },
    { sourceId: "abc", recipe: { title: "x" }, minutes: 25, talk },
    { sourceId: "abc", recipe: changed, minutes: 25 },
  ])("refuses a bad request (%#)", async (body) => {
    expect((await post(setup(), "/save-variant", body)).status).toBe(400);
  });
});

describe("deleting", () => {
  it("takes the notes, the talk and the reviews along, but no version", async () => {
    const t = setup();
    const soup = await add(t, { visibility: "public" });
    const fork = await add(t, { parentId: soup, visibility: "public" });
    await cook(t, soup, "session-1", ["Mehr Salz"]);
    await t.run(async (ctx) => {
      const by = { recipeId: soup, author: "user_visitor" };
      await ctx.db.insert("ratings", { ...by, stars: 5 });
      await ctx.db.insert("comments", { ...by, name: "x", text: "Gut" });
      await ctx.db.insert("talks", {
        owner: "owner",
        recipeId: soup,
        lines: [{ role: "user", text: "Hi" }],
      });
    });
    expect((await post(t, "/delete", { recipeId: soup })).status).toBe(200);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const left = await t.run(async (ctx) => [
      ...(await ctx.db.query("notes").collect()),
      ...(await ctx.db.query("talks").collect()),
      ...(await ctx.db.query("cookings").collect()),
      ...(await ctx.db.query("ratings").collect()),
      ...(await ctx.db.query("comments").collect()),
    ]);
    expect(left).toEqual([]);
    const recipes = await t.run((ctx) => ctx.db.query("recipes").collect());
    expect(recipes.map(({ _id }) => _id)).toEqual([fork]);
    expect(await publicView(t, fork)).toContain(fork);
    const [dish] = await t.query(internal.kitchen.dishes, {});
    expect(dish.recipeId).toBe(fork);
  });

  it("leaves alone what belongs to somebody else", async () => {
    const t = setup();
    const theirs = await add(t, { owner: "other", visibility: "public" });
    expect((await post(t, "/delete", { recipeId: theirs })).status).toBe(404);
    const details = await post(t, "/details", { recipeId: theirs });
    expect(await details.json()).toBeNull();
  });
});

describe("the household", () => {
  it("is remembered, and reaches only Claude", async () => {
    const t = setup();
    const read = async () => (await post(t, "/household")).json();
    expect(await read()).toEqual({ settings: null, name: null });
    answer({ ...reading, points: [] });
    answer(reading);
    await post(t, "/household/save", { about: "Egal", showName: false });
    const saved = await post(t, "/household/save", { about, showName: false });
    expect(await saved.json()).toEqual(household);
    expect(await read()).toEqual({ settings: household, name: null });

    const soup = await add(t, { visibility: "public" });
    const seen = await publicView(t, soup);
    for (const secret of ["Koriander", "about", "reading", "showName"]) {
      expect(seen).not.toContain(secret);
    }
    answer(directed);
    await post(t, "/directions", asking);
    // The cook's own words go along, not only what was read in them.
    expect(JSON.stringify(claude.requests[2].messages)).toContain(about);
  });

  it("is read again only when the text changes", async () => {
    const t = setup();
    answer(reading);
    const save = async (body: object) =>
      (await post(t, "/household/save", body)).json();
    await save({ about, showName: false });
    expect(await save({ about: ` ${about} `, showName: true })).toEqual({
      ...household,
      showName: true,
    });
    expect(claude.requests).toHaveLength(1);
    expect(await save({ about: " ", showName: true })).toMatchObject({
      about: "",
      reading: { portions: null, cookingDays: [], points: [] },
    });
    expect(claude.requests).toHaveLength(1);
  });

  it("takes from Claude only what makes sense", async () => {
    answer({
      portions: 400,
      cookingDays: [3, 9, 3, 0],
      vegetarian: "no",
      points: ["Mild", "x".repeat(81), "Mild"],
    });
    const response = await post(setup(), "/household/save", {
      about,
      showName: false,
    });
    expect(((await response.json()) as typeof household).reading).toEqual({
      portions: null,
      cookingDays: [0, 3],
      vegetarian: false,
      points: ["Mild"],
    });
  });

  it("keeps the old text when Claude gives no usable answer", async () => {
    const t = setup();
    for (const given of [reading, "?", "?"]) answer(given);
    await post(t, "/household/save", { about, showName: false });
    const failed = await post(t, "/household/save", {
      about: "Neu",
      showName: false,
    });
    expect(failed.status).toBe(502);
    const now = await (await post(t, "/household")).json();
    expect(now).toMatchObject({ settings: household });
  });

  it("names the cook on a dish only if they want that", async () => {
    const t = setup();
    const soup = await add(t, { visibility: "public" });
    const theirs = await add(t, { owner: "other", visibility: "public" });
    await t.run((ctx) =>
      ctx.db.insert("profiles", { userId: "user_owner", name: "Kochlöffel" }),
    );
    const cookOf = async (recipeId: string) =>
      (await t.query(api.site.recipe, { recipeId }))!.cook;
    expect(await cookOf(soup)).toBeNull();
    await post(t, "/household/save", { about: "", showName: false });
    expect(await cookOf(soup)).toBeNull();
    await post(t, "/household/save", { about: "", showName: true });
    expect(await cookOf(soup)).toBe("Kochlöffel");
    expect(await cookOf(theirs)).toBeNull();
  });

  it.each([
    { showName: true },
    { about: "x".repeat(1001), showName: true },
    { about, showName: "yes" },
  ])("refuses a bad request (%#)", async (body) => {
    expect((await post(setup(), "/household/save", body)).status).toBe(400);
  });

  it("knows when there is cooking again", () => {
    // A Thursday, with cooking on Sunday and Wednesday.
    expect(nextCookingIn(household, "2026-12-31")).toBe(3);
    // On a cooking day the next one counts.
    expect(nextCookingIn(household, "2027-01-03")).toBe(3);
    expect(nextCookingIn(household, "2027-01-06")).toBe(4);
    expect(
      nextCookingIn(
        { ...household, reading: { ...reading, cookingDays: [4] } },
        "2026-12-31",
      ),
    ).toBe(7);
    expect(nextCookingIn(null, "2026-12-31")).toBeNull();
  });
});

describe("a dish nobody cooked yet", () => {
  it("says so on the site until somebody did", async () => {
    const t = setup();
    const soup = await add(t, { visibility: "public", minutes: 20 });
    const older = await add(t, { visibility: "public" });
    const cooked = async (recipeId: string) =>
      (await t.query(api.site.recipe, { recipeId }))!.cooked;
    expect([await cooked(soup), await cooked(older)]).toEqual([false, true]);
    await cook(t, soup, "session-1");
    expect(await cooked(soup)).toBe(true);
  });
});

const sourceOf = (text: string) => ({ text, pick: null });

describe("routes", () => {
  const suggestion = { minutes: 20, recipe };
  const huge = "/9j/".padEnd(Math.ceil(MAX_PHOTO_BYTES / 3) * 4 + 8, "A");
  it.each([
    ["/look", { mimeType: "image/gif", data: "R0lGODlh" }],
    ["/look", { mimeType: "image/jpeg", data: "iVBORw0KGgoA" }],
    ["/look", { mimeType: "image/jpeg", data: "/9j/<svg" }],
    ["/look", { mimeType: "image/jpeg", data: huge }],
    ["/directions", { ...asking, items: [] }],
    ["/directions", { ...asking, text: "x".repeat(10_001) }],
    ["/directions", { ...asking, items: Array(41).fill("x") }],
    ["/directions", { ...asking, buy: undefined }],
    ["/directions", { ...asking, diet: "keto" }],
    ["/directions", { ...asking, portions: 0 }],
    ["/directions", { ...asking, today: "tomorrow" }],
    ["/directions", { ...asking, shown: Array(13).fill("x") }],
    ["/suggest", { ...wanted, direction: null }],
    ["/suggest", { ...wanted, meals: "ten", direction: curry }],
    ["/suggest", { ...wanted, direction: { title: "" } }],
    ["/refine", { items, diet: "meat", suggestion, wishes: [], wish: "" }],
    [
      "/refine",
      { items, diet: "meat", suggestion: { recipe }, wishes: [], wish: "Hi" },
    ],
    ["/suggest", { ...wanted, direction: curry, source: null }],
    ["/suggest", { ...wanted, direction: curry, source: { text: "Curry" } }],
    ["/suggest", { ...wanted, direction: curry, source: sourceOf(" ") }],
    [
      "/suggest",
      { ...wanted, direction: curry, source: sourceOf("x".repeat(100_001)) },
    ],
  ])("%s refuses a bad request (%#)", async (path, body) => {
    const response = await post(setup(), path, body);
    expect(response.status).toBe(400);
    expect(claude.requests).toHaveLength(0);
  });
});

describe("a new recipe from a text", () => {
  const chat = "Ich: Was koche ich heute? Meine Schwester Kim kommt.";
  const asked = (pick: string | null = null) => ({
    ...wanted,
    direction: curry,
    source: { text: chat, pick },
  });
  const written = { ...recipe, minutes: 20, ideas: ["Schärfer"] };
  const found = [{ title: "Tomatensuppe", note: "warm" }];

  /** Nothing that was sent may be left in any table. */
  const stored = (t: Test) =>
    t.run(async (ctx) => {
      const tables = ["recipes", "talks", "transcripts", "notes"] as const;
      const rows = await Promise.all(
        tables.map((table) => ctx.db.query(table).collect()),
      );
      return rows.flat();
    });

  it("answers with the recipe and stores nothing", async () => {
    const t = setup();
    answer({ found, recipe: written });
    const response = await post(t, "/suggest", asked());
    expect(await response.json()).toMatchObject({
      choices: [],
      suggestion: { minutes: 20, recipe: { title: recipe.title } },
    });
    expect(await stored(t)).toEqual([]);
  });

  it("lets the cook choose among several, then writes that one", async () => {
    const t = setup();
    const several = [...found, { title: "Curry", note: "mild" }];
    answer({ found: several, recipe: null });
    const first = await post(t, "/suggest", asked());
    expect(await first.json()).toEqual({ choices: several, suggestion: null });

    answer({ found: several, recipe: written });
    const second = await post(t, "/suggest", asked("Curry"));
    expect(await second.json()).toMatchObject({ choices: [] });
    expect(JSON.stringify(claude.requests[1].messages)).toContain("<chosen>");
    expect(await stored(t)).toEqual([]);
  });

  it("says so when there is nothing to cook", async () => {
    answer({ found: [], recipe: null });
    const response = await post(setup(), "/suggest", asked());
    expect(await response.json()).toEqual({ choices: [], suggestion: null });
  });
});

describe("planning", () => {
  it("reads a photo into a clean list", async () => {
    answer({ items: ["Karotten, 4", " karotten, 4 ", "", "Lauch"] });
    const response = await post(setup(), "/look", {
      mimeType: "image/jpeg",
      data: "/9j/AAAA",
    });
    expect(await response.json()).toEqual(["Karotten, 4", "Lauch"]);
  });

  it("offers only own dishes that exist, the best fitting first", async () => {
    const t = setup();
    const bare = await add(t, { title: "A" });
    const good = await add(t, { title: "B", ratings: { count: 2, sum: 9 } });
    const often = await add(t, { title: "C" });
    await cook(t, bare, "session-1");
    await cook(t, often, "session-2");
    await cook(t, often, "session-3");
    const dishes = await t.query(internal.kitchen.dishes, {});
    const at = (id: string) =>
      dishes.findIndex(({ recipeId }) => recipeId === id);
    answer({
      ...directed,
      matches: [
        { dish: 7, missing: [] },
        { dish: at(bare), missing: [] },
        { dish: at(often), missing: [] },
        { dish: at(good), missing: [] },
        { dish: at(good), missing: ["Basilikum"] },
      ],
    });
    const response = await post(t, "/directions", asking);
    const { matches } = (await response.json()) as {
      matches: { recipeId: string }[];
    };
    expect(matches.map(({ recipeId }) => recipeId)).toEqual([
      good,
      often,
      bare,
    ]);
  });

  it("says what is missing, and asks about leftovers of real dishes only", async () => {
    const t = setup();
    const soup = await add(t);
    await cook(t, soup, "session-1");
    answer({
      ...directed,
      items: ["Tomaten", "tomaten "],
      matches: [{ dish: 0, missing: ["Basilikum", "Erfunden"] }],
      leftovers: [
        { name: "Basilikum", from: "Tomatensuppe" },
        { name: "Sahne", from: "Erfunden" },
      ],
    });
    const response = await post(t, "/directions", {
      ...asking,
      items: [],
      text: "Ich habe Tomaten",
    });
    const { ideas, ...rest } = directed;
    expect(await response.json()).toEqual({
      ...rest,
      wishes: ideas,
      matches: [{ recipeId: soup, have: ["Tomaten"], missing: ["Basilikum"] }],
      leftovers: [{ name: "Basilikum", from: "Tomatensuppe" }],
    });
  });

  it("does not ask about leftovers from long ago", async () => {
    const t = setup();
    await cook(t, await add(t), "session-1");
    vi.advanceTimersByTime(9 * 24 * 60 * 60_000);
    answer({
      ...directed,
      leftovers: [{ name: "Basilikum", from: "Tomatensuppe" }],
    });
    const response = await post(t, "/directions", asking);
    expect(await response.json()).toMatchObject({ leftovers: [] });
  });

  it("plans portions and days for cooking ahead", async () => {
    const t = setup();
    answer(reading);
    answer(directed);
    await post(t, "/household/save", { about, showName: false });
    await post(t, "/directions", { ...asking, meals: "prep", useUp: true });
    const [, { system }] = claude.requests;
    expect(system).toContain("2 portions per meal, for the next 3 days");
    expect(system).toContain("use things up");
  });

  const rest = {
    text: "Ziehen lassen.",
    uses: [],
    timer: { label: "Suppe", minutes: 5 },
  };
  // Claude names an ingredient that is not listed.
  const written = {
    ...recipe,
    minutes: 20,
    ideas: ["Mehr Säure", "x".repeat(41), "Mehr Säure"],
    steps: [{ text: "Kochen.", uses: ["Tomaten", "Salz"], timer: null }, rest],
  };
  const read = {
    minutes: 20,
    ideas: ["Mehr Säure"],
    recipe: { ...recipe, steps: [{ text: "Kochen.", uses: items }, rest] },
  };

  it("writes the chosen direction, and stores nothing", async () => {
    const t = setup();
    answer({ dishes: [written, written] });
    const response = await post(t, "/suggest", {
      ...wanted,
      diet: "vegetarian",
      direction: curry,
    });
    expect(await response.json()).toEqual([read]);
    expect(claude.requests[0].system).toContain("Vegetarian only.");
    const stored = await t.run((ctx) => ctx.db.query("recipes").collect());
    expect(stored).toEqual([]);
  });

  it("asks again after an unusable answer, then gives up", async () => {
    const t = setup();
    const body = { ...wanted, meals: "prep", direction: curry };
    answer({ dishes: [] });
    answer({ dishes: [written, written] });
    expect(await (await post(t, "/suggest", body)).json()).toHaveLength(2);

    vi.spyOn(console, "error").mockImplementation(() => {});
    answer({}, "schema_enforcement_failed");
    answer({ dishes: [] });
    expect((await post(t, "/suggest", body)).status).toBe(502);
    answer({ dishes: [written] }, "max_tokens");
    expect((await post(t, "/suggest", body)).status).toBe(502);
  });

  it("answers a question without touching the recipe", async () => {
    answer({ answer: "Etwa zwanzig Minuten.", recipe: null });
    const response = await post(setup(), "/refine", {
      items,
      diet: "meat",
      suggestion: read,
      wishes: ["Mehr Säure"],
      wish: "Wie lange dauert das?",
    });
    expect(await response.json()).toEqual({
      answer: "Etwa zwanzig Minuten.",
      suggestion: null,
    });
  });

  it("passes on a long wish from its first word", async () => {
    answer({ answer: "Ohne Nüsse.", recipe: null });
    const wish = `KEINE NÜSSE ${"und viel Gemüse ".repeat(40)}`.trim();
    const response = await post(setup(), "/refine", {
      items,
      diet: "meat",
      suggestion: read,
      wishes: [wish],
      wish,
    });
    expect(response.status).toBe(200);
    expect(JSON.stringify(claude.requests[0].messages)).toContain(wish);
  });

  it("writes the recipe with everything said, from the first word", async () => {
    answer({ dishes: [written] });
    const said = `KEINE NÜSSE ${"und viel Gemüse ".repeat(100)}`.trim();
    const response = await post(setup(), "/suggest", {
      ...wanted,
      said,
      direction: curry,
    });
    expect(response.status).toBe(200);
    expect(JSON.stringify(claude.requests[0].messages)).toContain(said);
  });
});

describe("the model", () => {
  const chat = {
    history: [{ role: "user", text: "Und jetzt?" }],
    phase: "cooking",
    step: 0,
    notes: [],
    recipe,
    changed: false,
    proposal: null,
    timers: [],
  };
  const events = async (response: Response) =>
    (await response.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as unknown);
  it("is the same in cook mode and in planning, without a fallback", async () => {
    claude.answers.push({ stop_reason: "end_turn", text: "Rühren." });
    answer(directed);
    const t = setup();
    await events(await post(t, "/chat", chat));
    await post(t, "/directions", asking);
    expect(claude.requests).toHaveLength(2);
    for (const request of claude.requests) {
      expect(request).toMatchObject({
        model: CLAUDE_MODEL,
        output_config: { effort: "low" },
      });
      for (const key of ["fallbacks", "betas", "thinking", "temperature"]) {
        expect(request).not.toHaveProperty(key);
      }
    }
  });

  it("declining in cook mode ends in a friendly sentence", async () => {
    claude.answers.push({ stop_reason: "refusal", text: "Zuerst nimmst du" });
    const response = await post(setup(), "/chat", chat);
    expect(await events(response)).toEqual([
      { type: "text", delta: "Zuerst nimmst du" },
      { type: "refusal" },
      { type: "text", delta: REFUSAL_SENTENCE },
      { type: "done" },
    ]);
  });

  const suggestion = { minutes: 20, recipe };
  it.each([
    ["/look", { mimeType: "image/jpeg", data: "/9j/AAAA" }],
    ["/directions", asking],
    ["/suggest", { ...wanted, direction: curry }],
    [
      "/refine",
      { items, diet: "meat", suggestion, wishes: [], wish: "Schärfer" },
    ],
  ])("declining %s is a friendly sentence, asked once", async (path, body) => {
    answer("Angefangen", "refusal");
    const error = vi.spyOn(console, "error");
    const response = await post(setup(), path, body);
    expect(response.status).toBe(422);
    expect(await response.text()).toBe(REFUSAL_SENTENCE);
    expect(claude.requests).toHaveLength(1);
    expect(error).not.toHaveBeenCalled();
  });

  it("declining the settings keeps the old ones and says so", async () => {
    const t = setup();
    answer(reading);
    await post(t, "/household/save", { about, showName: false });
    answer("", "refusal");
    const response = await post(t, "/household/save", {
      about: "Neu",
      showName: false,
    });
    expect(response.status).toBe(422);
    expect(await response.text()).toBe(REFUSAL_SENTENCE);
    const now = await (await post(t, "/household")).json();
    expect(now).toMatchObject({ settings: household });
  });
});
