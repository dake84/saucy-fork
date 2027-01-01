// @vitest-environment node
/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  addRecipe,
  files,
  load,
  NO_NOTE,
  noteOf,
  phonePhoto,
  withPhoto,
} from "./photos.test-helpers";
import { MAX_DISH_PHOTO_BYTES } from "./planning";
import schema from "./schema";

const modules = import.meta.glob("./**/*.*s");
const setup = () => {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
};
type Test = ReturnType<typeof setup>;

const send = (
  t: Test,
  recipeId: string,
  body: Uint8Array<ArrayBuffer>,
  subject: string | null = "user_owner",
) =>
  (subject ? t.withIdentity({ subject }) : t).fetch(
    `/dish-photo?recipeId=${recipeId}`,
    { method: "POST", headers: { "Content-Type": "image/jpeg" }, body },
  );

/** Everything the public site says about the photo. */
const published = (t: Test, recipeId: Id<"recipes">) =>
  t.query(api.site.photo, { recipeId });

beforeEach(() => {
  vi.stubEnv("OWNER_WORKOS_USER_ID", "user_owner");
  vi.stubEnv("TEST_COOK_WORKOS_USER_ID", "user_test");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the cook's own photo of a dish", () => {
  it("replaces the generated one, without an AI mark or orphans", async () => {
    const t = setup();
    const { recipeId } = await withPhoto(t);
    const generated = await published(t, recipeId);
    expect(generated?.isAi).toBe(true);
    const before = await files(t);

    const response = await send(t, recipeId, await phonePhoto());

    expect(response.status).toBe(200);
    const own = await published(t, recipeId);
    expect(own?.isAi).toBe(false);
    expect(own?.url).not.toBe(generated?.url);
    const recipe = await load(t, recipeId);
    const kept = [recipe.imageId, ...recipe.imageVariants!.map(({ id }) => id)];
    expect((await files(t)).sort()).toEqual(kept.sort());
    expect(before.some((id) => kept.includes(id))).toBe(false);
    expect(recipe.imageSourceId).toBeUndefined();
  });

  it("is shown without EXIF, and the raw file not at all", async () => {
    const t = setup();
    const recipeId = await addRecipe(t);
    await send(t, recipeId, await phonePhoto());

    const recipe = await load(t, recipeId);
    const rawUrl = await t.run((ctx) => ctx.storage.getUrl(recipe.imageId!));
    const shown = await published(t, recipeId);
    const page = await t.query(api.site.recipe, { recipeId });
    const list = await t.query(api.site.cookbook, {});
    expect(JSON.stringify([shown, page, list])).not.toContain(rawUrl);
    expect(JSON.stringify([shown, page, list])).not.toContain(recipe.imageId);
    expect(shown?.sources).toHaveLength(recipe.imageVariants!.length);
    for (const { id } of recipe.imageVariants!) {
      const bytes = await t.run(async (ctx) =>
        (await ctx.storage.get(id))!.arrayBuffer(),
      );
      // Neither EXIF nor an AI note.
      expect(await noteOf(new Uint8Array(bytes))).toEqual(NO_NOTE);
    }
  });

  it("belongs to the version that was cooked, not to the original", async () => {
    const t = setup();
    const { recipeId: original } = await withPhoto(t);
    const variant = await addRecipe(t);
    await t.run((ctx) =>
      ctx.db.patch("recipes", variant, { parentId: original }),
    );
    const before = await published(t, original);

    await send(t, variant, await phonePhoto());

    expect((await published(t, variant))?.isAi).toBe(false);
    expect(await published(t, original)).toEqual(before);
  });

  it("is refused if it is too large", async () => {
    const t = setup();
    const { recipeId } = await withPhoto(t);
    const before = await files(t);
    const huge = new Uint8Array(MAX_DISH_PHOTO_BYTES + 1);
    huge.set([0xff, 0xd8, 0xff]);

    expect((await send(t, recipeId, huge)).status).toBe(413);

    expect(await files(t)).toEqual(before);
    expect((await published(t, recipeId))?.isAi).toBe(true);
  });

  it("is refused in any other format", async () => {
    const t = setup();
    const { recipeId } = await withPhoto(t);
    const before = await files(t);
    const gif = new Uint8Array(
      await sharp({
        create: { width: 10, height: 10, channels: 3, background: "#000" },
      })
        .gif()
        .toBuffer(),
    );

    // Also when it claims to be a JPEG, as `send` does.
    expect((await send(t, recipeId, gif)).status).toBe(415);
    expect((await send(t, recipeId, new Uint8Array())).status).toBe(415);

    expect(await files(t)).toEqual(before);
  });

  it("keeps the photo before if the file turns out broken", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = setup();
    const { recipeId } = await withPhoto(t);
    const before = await files(t);
    const shown = await published(t, recipeId);

    const broken = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
    expect((await send(t, recipeId, broken)).status).toBe(502);

    expect(await files(t)).toEqual(before);
    expect(await published(t, recipeId)).toEqual(shown);
    vi.restoreAllMocks();
  });

  it.each([
    [null, 401],
    ["user_other", 403],
    ["user_test", 403],
  ])("can only be sent by the owner, not %s", async (subject, status) => {
    const t = setup();
    const recipeId = await addRecipe(t);

    const response = await send(t, recipeId, await phonePhoto(), subject);

    expect(response.status).toBe(status);
    expect(await files(t)).toEqual([]);
    expect((await load(t, recipeId)).imageVariants).toBeUndefined();
  });

  it("is refused for a recipe that is not there", async () => {
    const t = setup();
    const recipeId = await addRecipe(t);
    await t.run((ctx) => ctx.db.delete("recipes", recipeId));

    const response = await send(t, recipeId, await phonePhoto());

    expect(response.status).toBe(404);
    expect(await files(t)).toEqual([]);
  });

  /** Cooks a recipe of `addRecipe` with this much leek. */
  const finish = async (t: Test, recipeId: Id<"recipes">, amount: string) => {
    const done = await t
      .withIdentity({ subject: "user_owner" })
      .fetch("/finish", {
        method: "POST",
        body: JSON.stringify({
          sessionId: "session-1",
          recipeId,
          recipe: {
            title: "Soup",
            servings: 2,
            ingredients: [{ name: "leek", amount }],
            steps: [{ text: "Cook.", uses: ["leek"] }],
          },
          notes: [],
          draft: null,
        }),
      });
    return (await done.json()) as { recipeId: Id<"recipes"> | null };
  };

  it("can be given to the version a finished cooking made", async () => {
    const t = setup();
    const { recipeId: original } = await withPhoto(t);
    const before = await published(t, original);
    const { recipeId } = await finish(t, original, "2");
    expect(recipeId).not.toBe(original);

    expect((await send(t, recipeId!, await phonePhoto())).status).toBe(200);

    expect((await published(t, recipeId!))?.isAi).toBe(false);
    expect(await published(t, original)).toEqual(before);
  });

  it("is not offered after cooking an unpublished recipe", async () => {
    const t = setup();
    const draft = await addRecipe(t);
    await t.run((ctx) =>
      ctx.db.patch("recipes", draft, { visibility: "draft" }),
    );

    expect(await finish(t, draft, "1")).toEqual({ recipeId: null });
  });
});
