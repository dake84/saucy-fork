// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import type { RegisteredQuery } from "convex/server";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/*.*s");
const DAY = 24 * 60 * 60_000;
const IP = "203.0.113.7";

const setup = () => {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
};
type Test = ReturnType<typeof setup>;

const person = (subject: string) => ({
  subject,
  issuer: "https://api.workos.com/",
});
const as = (t: Test, subject: string, ip = IP) =>
  t.withRequestMetadata({ ip }).withIdentity(person(subject));

const recipe = {
  title: "Suppe",
  servings: 2,
  ingredients: [{ name: "Tomaten", amount: "400 g" }],
  steps: [{ text: "Alles kochen.", uses: ["Tomaten"] }],
};
const add = (t: Test): Promise<Id<"recipes">> =>
  t.run((ctx) =>
    ctx.db.insert("recipes", {
      ...recipe,
      owner: "owner",
      tags: [],
      visibility: "public",
    }),
  );

const stored = (t: Test) =>
  t.run(async (ctx) =>
    (await ctx.db.query("writeAddresses").collect()).map(
      ({ userId, kind, ip }) => ({ userId, kind, ip }),
    ),
  );

const post = (
  client: Pick<Test, "fetch">,
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
) =>
  client.fetch(path, {
    method: "POST",
    headers,
    body: body instanceof Blob ? body : JSON.stringify(body),
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OWNER_WORKOS_USER_ID", "user_owner");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("addresses of writes", () => {
  it("are kept for the account, ratings and comments", async () => {
    const t = setup();
    const recipeId = await add(t);
    const anna = as(t, "user_anna");

    await anna.mutation(api.accounts.join, {});
    await anna.mutation(api.accounts.update, { name: "Anna" });
    await anna.mutation(api.reviews.rate, { recipeId, stars: 4 });
    await anna.mutation(api.reviews.addComment, { recipeId, text: "Gut" });
    const { page } = await anna.query(api.reviews.comments, {
      recipeId,
      paginationOpts: { numItems: 10, cursor: null },
    });
    await anna.mutation(api.reviews.removeComment, { commentId: page[0]._id });

    expect(await stored(t)).toEqual(
      ["account", "account", "rating", "comment", "comment"].map((kind) => ({
        userId: "user_anna",
        kind,
        ip: IP,
      })),
    );
  });

  it("are not kept for reading or for a call that writes nothing", async () => {
    const t = setup();
    const recipeId = await add(t);
    const anna = as(t, "user_anna");
    await anna.mutation(api.accounts.join, {});

    await anna.mutation(api.accounts.join, {});
    await anna.query(api.accounts.me, {});
    await anna.query(api.site.recipe, { recipeId });
    await post(anna, "/recipe", { recipeId });
    await post(anna, "/dishes", {});
    await post(anna, "/access", {});
    await expect(
      anna.mutation(api.reviews.rate, { recipeId, stars: 9 }),
    ).rejects.toThrow();

    expect(await stored(t)).toHaveLength(1);
  });

  it("are kept for everything the owner's kitchen writes", async () => {
    const t = setup();
    const recipeId = await add(t);
    const owner = as(t, "user_owner");
    const expectKind = async (kind: string, call: Promise<Response>) => {
      const before = (await stored(t)).length;
      expect((await call).status).toBe(200);
      expect((await stored(t)).slice(before)).toEqual([
        { userId: "user_owner", kind, ip: IP },
      ]);
    };

    await expectKind(
      "cooking",
      post(owner, "/finish", {
        sessionId: "session-1",
        recipeId,
        recipe,
        notes: [],
        draft: null,
      }),
    );
    await expectKind(
      "cooking",
      post(owner, "/transcript", {
        sessionId: "session-1",
        lines: [{ at: 1, role: "user", text: "weiter", outcome: "command" }],
      }),
    );
    await expectKind(
      "recipe",
      post(owner, "/save", { recipe, minutes: 20, talk: [] }),
    );
    await expectKind(
      "recipe",
      post(owner, "/save-variant", {
        sourceId: recipeId,
        recipe: { ...recipe, title: "Suppe scharf" },
        minutes: 20,
        talk: [],
      }),
    );
    await expectKind("recipe", post(owner, "/delete", { recipeId }));
    await expectKind(
      "household",
      post(owner, "/household/save", { about: "", showName: false }),
    );
  });

  it("are kept for the owner's photos", async () => {
    const t = setup();
    const recipeId = await add(t);
    const owner = as(t, "user_owner");

    // Neither route gets far enough without a provider, but both have written.
    const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])]);
    await post(owner, `/dish-photo?recipeId=${recipeId}`, png);
    expect(await stored(t)).toEqual([
      { userId: "user_owner", kind: "photo", ip: IP },
    ]);
    vi.stubEnv("TREG_TOKEN", "token");
    vi.stubGlobal("fetch", async () => new Response("no", { status: 500 }));
    await post(owner, "/product-photo", {
      recipeId,
      ingredients: ["Tomaten"],
    });
    expect((await stored(t)).map(({ kind }) => kind)).toEqual([
      "photo",
      "usage",
      "photo",
    ]);
  });

  it("are kept when voice or AI use is counted", async () => {
    const t = setup();
    vi.stubEnv("ASSEMBLYAI_API_KEY", "key");
    vi.stubGlobal("fetch", async () => Response.json({ token: "short" }));

    await post(as(t, "user_anna"), "/token?product=streaming", {});
    await post(as(t, "user_owner", "198.51.100.2"), "/token?product=tts", {});

    expect(await stored(t)).toEqual([
      { userId: "user_anna", kind: "usage", ip: IP },
      { userId: "user_owner", kind: "usage", ip: "198.51.100.2" },
    ]);
  });

  it("come from the server, never from what the client says", async () => {
    const t = setup();
    await post(
      as(t, "user_owner"),
      "/save",
      { recipe, minutes: 20, talk: [], ip: "192.0.2.99" },
      { "X-Forwarded-For": "192.0.2.99" },
    );
    expect((await stored(t)).map(({ ip }) => ip)).toEqual([IP]);
  });

  it("are returned by no public query", async () => {
    const t = setup();
    const recipeId = await add(t);
    const anna = as(t, "user_anna");
    const owner = as(t, "user_owner");
    await anna.mutation(api.accounts.join, {});
    await anna.mutation(api.reviews.rate, { recipeId, stars: 4 });
    await anna.mutation(api.reviews.addComment, { recipeId, text: "Gut" });
    expect(await stored(t)).toHaveLength(3);

    const calls = {
      "accounts:me": () => anna.query(api.accounts.me, {}),
      "reviews:mine": () => anna.query(api.reviews.mine, { recipeId }),
      "reviews:comments": () =>
        anna.query(api.reviews.comments, {
          recipeId,
          paginationOpts: { numItems: 10, cursor: null },
        }),
      "site:cookbook": () => anna.query(api.site.cookbook, {}),
      "site:recipe": () => anna.query(api.site.recipe, { recipeId }),
      "site:photo": () => anna.query(api.site.photo, { recipeId }),
      // As the owner, or they would have nothing to say.
      "owner:dishes": () => owner.query(api.owner.dishes, {}),
      "owner:recipe": () => owner.query(api.owner.recipe, { recipeId }),
      "owner:details": () => owner.query(api.owner.details, { recipeId }),
      "owner:household": () => owner.query(api.owner.household, {}),
      "liveCooking:current": () => owner.query(api.liveCooking.current, {}),
    };
    // A new public query has to be added above.
    const found: string[] = [];
    for (const [path, load] of Object.entries(modules)) {
      if (/_generated|\.test|\.config\./.test(path)) continue;
      const exports = (await load()) as Record<string, unknown>;
      for (const [name, value] of Object.entries(exports)) {
        const fn = value as Partial<
          RegisteredQuery<"public", Record<string, never>, null>
        >;
        if (fn?.isQuery && fn.isPublic) {
          found.push(`${path.slice(2, -3)}:${name}`);
        }
      }
    }
    expect(found.sort()).toEqual(Object.keys(calls).sort());
    for (const call of Object.values(calls)) {
      expect(JSON.stringify(await call())).not.toContain(IP);
    }
  });

  it("are deleted after 30 days", async () => {
    const t = setup();
    await as(t, "user_anna").mutation(api.accounts.join, {});
    vi.advanceTimersByTime(29 * DAY);
    await as(t, "user_ben").mutation(api.accounts.join, {});

    await t.mutation(internal.writeAddresses.expire, {});
    expect(await stored(t)).toHaveLength(2);
    vi.advanceTimersByTime(DAY + 1);
    await t.mutation(internal.writeAddresses.expire, {});
    expect((await stored(t)).map(({ userId }) => userId)).toEqual(["user_ben"]);
  });

  it("are deleted with the account, and only that one's", async () => {
    const t = setup();
    vi.stubEnv("WORKOS_API_KEY", "key");
    vi.stubGlobal("fetch", async () => new Response(null, { status: 200 }));
    const anna = as(t, "user_anna");
    await anna.mutation(api.accounts.join, {});
    await as(t, "user_ben").mutation(api.accounts.join, {});

    await anna.action(api.accounts.remove, {});
    expect((await stored(t)).map(({ userId }) => userId)).toEqual(["user_ben"]);

    // A token that is still valid can count usage once more.
    await t.withRequestMetadata({ ip: IP }).mutation(internal.demo.spend, {
      userId: "user_anna",
      kind: "claude",
      amount: 1,
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await stored(t)).map(({ userId }) => userId)).toEqual(["user_ben"]);
  });
});
