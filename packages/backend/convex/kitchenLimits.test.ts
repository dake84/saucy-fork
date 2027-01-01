import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const setup = () => {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
};
type Test = ReturnType<typeof setup>;

const post = (t: Pick<Test, "fetch">, path: string, body?: unknown) =>
  t.fetch(path, { method: "POST", body: JSON.stringify(body) });
const asOwner = (t: Test) => t.withIdentity({ subject: "user_owner" });
const asVisitor = (t: Test) => t.withIdentity({ subject: "user_visitor" });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OWNER_WORKOS_USER_ID", "user_owner");
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  vi.stubEnv("ASSEMBLYAI_API_KEY", "");
  vi.stubEnv("TREG_TOKEN", "");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const paths = [
  "/access",
  "/token?product=tts",
  "/token?product=streaming",
  "/chat",
  "/recipe",
  "/finish",
  "/dishes",
  "/save",
  "/adapt",
  "/save-variant",
  "/details",
  "/delete",
  "/household",
  "/household/save",
  "/look",
  "/directions",
  "/suggest",
  "/refine",
  "/transcript",
  "/product-photo",
  "/dish-photo",
];

describe("the kitchen routes", () => {
  it("lists every route here", async () => {
    const { default: http } = await import("./http");
    const routes = http
      .getRoutes()
      .filter(([, method]) => method === "POST")
      .map(([path]) => path);
    expect(new Set(paths.map((path) => path.split("?")[0]))).toEqual(
      new Set(routes),
    );
  });

  it.each(paths)("%s refuses who is not signed in", async (path) => {
    expect((await post(setup(), path)).status).toBe(401);
  });

  it.each(paths)("%s refuses a visitor's account", async (path) => {
    expect((await post(asVisitor(setup()), path)).status).toBe(403);
  });

  it.each(paths)("%s refuses everyone without an owner", async (path) => {
    vi.stubEnv("OWNER_WORKOS_USER_ID", "");
    expect((await post(asOwner(setup()), path)).status).toBe(403);
  });

  it("lets the owner in", async () => {
    expect((await post(asOwner(setup()), "/access")).status).toBe(204);
  });
});

describe("the test cook", () => {
  const asTester = (t: Test) => t.withIdentity({ subject: "user_tester" });
  const reads = ["/access", "/recipe", "/dishes"];

  it.each(paths.filter((path) => !reads.includes(path)))(
    "%s is closed to them: it spends, changes or is private",
    async (path) => {
      vi.stubEnv("TEST_COOK_WORKOS_USER_ID", "user_tester");
      expect((await post(asTester(setup()), path)).status).toBe(403);
    },
  );

  it("sees the dishes without the cook's history", async () => {
    vi.stubEnv("TEST_COOK_WORKOS_USER_ID", "user_tester");
    const t = setup();
    await t.run(async (ctx) => {
      const soup = {
        owner: "owner",
        tags: [],
        servings: 2,
        ingredients: [{ name: "leek", amount: "1" }],
        steps: [{ text: "Cook.", uses: ["leek"] }],
      };
      const recipeId = await ctx.db.insert("recipes", {
        ...soup,
        title: "Soup",
        visibility: "public",
      });
      await ctx.db.insert("recipes", {
        ...soup,
        title: "Unfinished",
        visibility: "draft",
      });
      await ctx.db.insert("cookings", {
        owner: "owner",
        sessionId: "one",
        recipeId,
      });
      await ctx.db.insert("notes", {
        owner: "owner",
        recipeId,
        text: "private",
      });
    });
    const dishes = await (await post(asTester(t), "/dishes")).json();
    expect(dishes).toHaveLength(1);
    expect(dishes[0]).toMatchObject({
      notes: [],
      cookedAt: null,
      timesCooked: 0,
    });
  });

  const content = {
    servings: 2,
    ingredients: [{ name: "leek", amount: "1" }],
    steps: [{ text: "Cook.", uses: ["leek"] }],
  };
  const addRecipe = (t: Test, visibility: "public" | "draft") =>
    t.run((ctx) =>
      ctx.db.insert("recipes", {
        ...content,
        title: "Soup",
        owner: "owner",
        tags: [],
        visibility,
      }),
    );

  it("cooks a published recipe, but gets no draft", async () => {
    vi.stubEnv("TEST_COOK_WORKOS_USER_ID", "user_tester");
    const t = setup();
    const published = await addRecipe(t, "public");
    const draft = await addRecipe(t, "draft");
    const ask = (recipeId: string) =>
      post(asTester(t), "/recipe", { recipeId });

    const found = await ask(published);
    expect(found.status).toBe(200);
    expect(await found.json()).toMatchObject(content);

    // A draft is answered like a recipe that does not exist.
    const refused = await ask(draft);
    const unknown = await ask("nothing");
    expect(refused.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(await refused.text()).toBe(await unknown.text());
  });

  it("leaves the owner their drafts", async () => {
    vi.stubEnv("TEST_COOK_WORKOS_USER_ID", "user_tester");
    const t = setup();
    const recipeId = await addRecipe(t, "draft");
    const found = await post(asOwner(t), "/recipe", { recipeId });
    expect(found.status).toBe(200);
    expect(await found.json()).toMatchObject(content);
  });
});

describe("the limits of the paid services", () => {
  it.each([
    ["/product-photo", 10],
    ["/chat", 150],
    ["/token?product=streaming", 40],
  ])("%s stops after %i requests", async (path, capacity) => {
    const owner = asOwner(setup());
    for (let i = 0; i < capacity; i++) {
      expect((await post(owner, path)).status).not.toBe(429);
    }
    const refused = await post(owner, path);
    expect(refused.status).toBe(429);
    expect(await refused.text()).toMatch(/Try again in \d+ min/);
    // The rest of the kitchen still works.
    expect((await post(owner, "/access")).status).toBe(204);
  });

  it("are not used up by visitors", async () => {
    const t = setup();
    for (let i = 0; i < 20; i++) await post(asVisitor(t), "/product-photo");
    expect((await post(asOwner(t), "/product-photo")).status).not.toBe(429);
  });
});

describe("the product photo", () => {
  it("is not made for a recipe that does not exist", async () => {
    vi.stubEnv("TREG_TOKEN", "token");
    const paid = vi.fn();
    vi.stubGlobal("fetch", paid);
    const response = await post(asOwner(setup()), "/product-photo", {
      title: "Soup",
      ingredients: ["leek"],
      recipeId: "nope",
    });
    vi.unstubAllGlobals();
    expect(response.status).toBe(404);
    expect(paid).not.toHaveBeenCalled();
  });

  it("only knows the owner's own recipes", async () => {
    const found = await setup().query(internal.recipes.findOwn, {
      recipeId: "nope",
    });
    expect(found).toBeNull();
  });
});
