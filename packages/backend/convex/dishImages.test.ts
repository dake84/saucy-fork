// @vitest-environment node
/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { v } from "convex/values";
import { existsSync, readFileSync } from "node:fs";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import {
  addRecipe,
  EDITED,
  fastForward,
  files,
  GENERATED,
  gptImageAnswers,
  NO_NOTE,
  noteOf,
  load,
  phonePhoto,
  upload,
  withPhoto,
} from "./photos.test-helpers";
import schema from "./schema";

const modules = import.meta.glob("./**/*.*s");

const setup = () => {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
};
type Test = ReturnType<typeof setup>;

const bytesOf = async (t: Test, id: Id<"_storage">) =>
  new Uint8Array(
    await t.run(async (ctx) => (await ctx.storage.get(id))!.arrayBuffer()),
  );

beforeEach(() => {
  vi.stubEnv("OWNER_WORKOS_USER_ID", "user_owner");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the variants of a photo", () => {
  it("are WebP in several widths, upright and without EXIF", async () => {
    const t = setup();
    const raw = await phonePhoto(2000, 1600);
    expect((await sharp(raw).metadata()).exif).toBeDefined();
    const recipeId = await addRecipe(t);
    await t.action(internal.dishImages.attach, {
      recipeId,
      imageId: await upload(t, raw),
      isAi: false,
    });

    const { imageVariants = [] } = await load(t, recipeId);
    expect(imageVariants.map(({ width }) => width)).toEqual([480, 800, 1200]);
    for (const { id, width } of imageVariants) {
      const made = await sharp(await bytesOf(t, id)).metadata();
      expect(made).toMatchObject({ format: "webp", width });
      // Turned as the camera said: now higher than wide.
      expect(made.height).toBe(width * 1.25);
      expect(made.exif).toBeUndefined();
      expect(made.xmp).toBeUndefined();
      expect(made.iptc).toBeUndefined();
      expect(made.orientation).toBeUndefined();
    }
  });

  it("are never wider than the raw photo", async () => {
    const t = setup();
    const recipeId = await addRecipe(t);
    await t.action(internal.dishImages.attach, {
      recipeId,
      imageId: await upload(t, await phonePhoto(900, 600)),
      isAi: false,
    });
    const { imageVariants } = await load(t, recipeId);
    expect(imageVariants?.map(({ width }) => width)).toEqual([480, 600]);
  });
});

/** A phone photo that brings XMP of its own along. */
const photoWithXmp = async () =>
  new Uint8Array(
    await sharp(await phonePhoto())
      .keepExif()
      .withXmp(
        '<x:xmpmeta xmlns:x="adobe:ns:meta/"><secret>Cook</secret></x:xmpmeta>',
      )
      .toBuffer(),
  );

const notesOf = async (t: Test, recipeId: Id<"recipes">) => {
  const { imageVariants = [] } = await load(t, recipeId);
  return Promise.all(
    imageVariants.map(async ({ id }) => noteOf(await bytesOf(t, id))),
  );
};

/** Attaches a photo and takes the note out of its variants again. */
async function withoutNote(t: Test, sourceId?: Id<"_storage">) {
  const recipeId = await addRecipe(t);
  await t.action(internal.dishImages.attach, {
    recipeId,
    imageId: await upload(t, await phonePhoto()),
    ...(sourceId ? { sourceId } : {}),
    isAi: false,
  });
  await t.run((ctx) => ctx.db.patch("recipes", recipeId, { imageIsAi: true }));
  return recipeId;
}

describe("the AI note", () => {
  it.each([
    ["a generated picture", false, true, GENERATED],
    ["a picture made from an own photo", true, true, EDITED],
    ["an own photo", false, false, NO_NOTE],
  ])(
    "is all the metadata of %s's variants, the raw files stay",
    async (_, fromOwn, isAi, expected) => {
      const t = setup();
      const recipeId = await addRecipe(t);
      const raw = await photoWithXmp();
      const own = await photoWithXmp();
      const sourceId = fromOwn ? await upload(t, own) : undefined;
      await t.action(internal.dishImages.attach, {
        recipeId,
        imageId: await upload(t, raw),
        ...(sourceId ? { sourceId } : {}),
        isAi,
      });

      expect(await notesOf(t, recipeId)).toEqual([
        expected,
        expected,
        expected,
      ]);
      const recipe = await load(t, recipeId);
      expect(await bytesOf(t, recipe.imageId!)).toEqual(raw);
      if (sourceId) expect(await bytesOf(t, sourceId)).toEqual(own);
    },
  );

  it("is added to old variants once, and the old files go", async () => {
    const t = setup();
    const source = await upload(t, await phonePhoto(900, 900));
    const generated = await withoutNote(t);
    const edited = await withoutNote(t, source);
    const own = await addRecipe(t);
    await t.action(internal.dishImages.attach, {
      recipeId: own,
      imageId: await upload(t, await phonePhoto()),
      isAi: false,
    });
    const before = await load(t, edited);
    const raw = await bytesOf(t, before.imageId!);
    const sourceBytes = await bytesOf(t, source);
    const ownBefore = await load(t, own);
    const count = (await files(t)).length;

    expect(await t.action(internal.dishImages.addAiNotes, {})).toEqual({
      remade: 2,
      failed: 0,
    });
    expect((await notesOf(t, generated))[0]).toEqual(GENERATED);
    expect(await notesOf(t, edited)).toEqual([EDITED, EDITED, EDITED]);
    expect(await load(t, own)).toEqual(ownBefore);
    const after = await load(t, edited);
    expect(after.imageId).toBe(before.imageId);
    expect(after.imageSourceId).toBe(source);
    expect(await bytesOf(t, after.imageId!)).toEqual(raw);
    expect(await bytesOf(t, source)).toEqual(sourceBytes);
    const left = await files(t);
    expect(left).toHaveLength(count);
    for (const { id } of before.imageVariants!) expect(left).not.toContain(id);

    expect(await t.action(internal.dishImages.addAiNotes, {})).toEqual({
      remade: 0,
      failed: 0,
    });
    expect(await files(t)).toEqual(left);
  });

  it("is in the variants the backfill makes", async () => {
    const t = setup();
    const recipeId = await addRecipe(t, await upload(t, await phonePhoto()));
    await t.run((ctx) =>
      ctx.db.patch("recipes", recipeId, { imageIsAi: true }),
    );
    await t.action(internal.dishImages.backfill, {});
    expect(await notesOf(t, recipeId)).toEqual([
      GENERATED,
      GENERATED,
      GENERATED,
    ]);
  });
});

describe("raw photos", () => {
  it("are returned by no public query", async () => {
    const t = setup();
    const { recipeId, imageId, sourceId } = await withPhoto(t);
    // Stored before there were variants: the file is raw all the same.
    const oldId = await upload(t, await phonePhoto());
    const old = await addRecipe(t, oldId);
    const secret = [imageId, sourceId, oldId];
    for (const id of [imageId, sourceId, oldId]) {
      secret.push(
        (await t.run((ctx) => ctx.storage.getUrl(id))) as Id<"_storage">,
      );
    }

    const owner = t.withIdentity({ subject: "user_owner" });
    const page = { numItems: 10, cursor: null };
    const answers = [
      await t.query(api.site.cookbook, {}),
      await t.query(api.site.recipe, { recipeId }),
      await t.query(api.site.recipe, { recipeId: old }),
      await owner.query(api.reviews.comments, {
        recipeId,
        paginationOpts: page,
      }),
      await owner.query(api.reviews.mine, { recipeId }),
      await owner.query(api.accounts.me, {}),
    ];
    const sent = JSON.stringify(answers);
    for (const value of secret) expect(sent).not.toContain(value);

    const shown = await t.query(api.site.recipe, { recipeId });
    expect(shown?.image?.sources.map(({ width }) => width)).toEqual([
      480, 800, 1000,
    ]);
    expect(shown?.image?.url).toBe(shown?.image?.sources.at(-1)?.url);
    expect((await t.query(api.site.recipe, { recipeId: old }))?.image).toBe(
      null,
    );
  });

  it("are kept, the generated one and the cook's own", async () => {
    const t = setup();
    vi.stubEnv("TREG_TOKEN", "token");
    const generated = await phonePhoto(1024, 1024);
    vi.stubGlobal("fetch", gptImageAnswers(generated));
    const recipeId = await addRecipe(t);
    const own = await phonePhoto(800, 800);
    const response = await fastForward(() =>
      t.withIdentity({ subject: "user_owner" }).fetch("/product-photo", {
        method: "POST",
        body: JSON.stringify({
          recipeId,
          ingredients: ["leek"],
          sourceImage: {
            mimeType: "image/jpeg",
            data: Buffer.from(own).toString("base64"),
          },
        }),
      }),
    );
    expect(response.status).toBe(200);

    const { imageId, imageSourceId, imageIsAi } = await load(t, recipeId);
    expect(imageIsAi).toBe(true);
    expect((await bytesOf(t, imageId!)).length).toBe(generated.length);
    expect((await bytesOf(t, imageSourceId!)).length).toBe(own.length);
    const answer = await response.text();
    for (const id of [imageId!, imageSourceId!]) {
      const url = await t.run((ctx) => ctx.storage.getUrl(id));
      expect(answer).not.toContain(id);
      expect(answer).not.toContain(url);
    }
  });
});

describe("no file is left over", () => {
  it("after a photo is replaced", async () => {
    const t = setup();
    const { recipeId } = await withPhoto(t);
    const next = await upload(t, await phonePhoto(500, 500));
    await t.action(internal.dishImages.attach, {
      recipeId,
      imageId: next,
      isAi: false,
    });
    const recipe = await load(t, recipeId);
    expect(recipe.imageSourceId).toBeUndefined();
    expect((await files(t)).sort()).toEqual(
      [next, ...recipe.imageVariants!.map(({ id }) => id)].sort(),
    );
  });

  it("after the recipe is deleted", async () => {
    vi.useFakeTimers();
    const t = setup();
    const { recipeId } = await withPhoto(t);
    await t.mutation(internal.kitchen.remove, { recipeId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    vi.useRealTimers();
    expect(await files(t)).toEqual([]);
  });

  it("after a cooking drops its draft", async () => {
    const t = setup();
    const recipe = {
      title: "Soup",
      servings: 2,
      ingredients: [{ name: "leek", amount: "1" }],
      steps: [{ text: "Cook.", uses: ["leek"] }],
    };
    const cooking = { sessionId: "s", recipeId: null, recipe, notes: [] };
    await t.mutation(internal.cookings.record, { ...cooking, draft: recipe });
    const draftId = (await t.run((ctx) => ctx.db.query("cookings").first()))!
      .draftId!;
    await t.action(internal.dishImages.attach, {
      recipeId: draftId,
      imageId: await upload(t, await phonePhoto()),
      isAi: false,
    });
    await t.mutation(internal.cookings.record, { ...cooking, draft: null });
    expect(await files(t)).toEqual([]);
  });

  it("after a file that is no photo, and the old photo stays", async () => {
    const t = setup();
    const { recipeId } = await withPhoto(t);
    const before = (await files(t)).sort();
    const broken = await upload(t, new TextEncoder().encode("no photo"));
    await expect(
      t.action(internal.dishImages.attach, {
        recipeId,
        imageId: broken,
        isAi: false,
      }),
    ).rejects.toThrow();
    expect((await files(t)).sort()).toEqual(before);
  });

  it("when the recipe is gone before its photo arrives", async () => {
    const t = setup();
    const recipeId = await addRecipe(t);
    await t.run((ctx) => ctx.db.delete("recipes", recipeId));
    const imageId = await upload(t, await phonePhoto());
    await expect(
      t.action(internal.dishImages.attach, {
        recipeId,
        imageId,
        isAi: false,
      }),
    ).rejects.toThrow("not found");
    expect(await files(t)).toEqual([]);
  });
});

describe("the backfill", () => {
  it("moves the old photo to a new raw file and can run again", async () => {
    const t = setup();
    const raw = await phonePhoto();
    const oldId = await upload(t, raw);
    const recipeId = await addRecipe(t, oldId);
    await addRecipe(t);

    expect(await t.action(internal.dishImages.backfill, {})).toEqual({
      processed: 1,
      failed: 0,
    });
    const recipe = await load(t, recipeId);
    expect(recipe.imageVariants).toHaveLength(3);
    // Its URL was public once, and only deleting the file revokes that.
    expect(recipe.imageId).not.toBe(oldId);
    expect(await t.run((ctx) => ctx.storage.getUrl(oldId))).toBeNull();
    expect(await bytesOf(t, recipe.imageId!)).toEqual(raw);
    const after = await files(t);
    expect(after.sort()).toEqual(
      [recipe.imageId!, ...recipe.imageVariants!.map(({ id }) => id)].sort(),
    );

    expect(await t.action(internal.dishImages.backfill, {})).toEqual({
      processed: 0,
      failed: 0,
    });
    expect((await files(t)).sort()).toEqual(after);
  });

  it("revokes a file two recipes share only after both have it", async () => {
    const t = setup();
    const oldId = await upload(t, await phonePhoto());
    const first = await addRecipe(t, oldId);
    const second = await addRecipe(t, oldId);

    expect(await t.action(internal.dishImages.backfill, {})).toEqual({
      processed: 2,
      failed: 0,
    });
    for (const recipeId of [first, second]) {
      expect((await load(t, recipeId)).imageId).not.toBe(oldId);
    }
    expect(await files(t)).not.toContain(oldId);
  });

  it("leaves no file behind if storing its result fails", async () => {
    const recipes = await import("./recipes");
    const t = convexTest(schema, {
      ...modules,
      "./recipes.ts": async () => ({
        ...recipes,
        setVariants: internalMutation({
          args: { recipeId: v.any(), imageId: v.any(), variants: v.any() },
          handler: () => {
            throw new Error("no room");
          },
        }),
      }),
    });
    const imageId = await upload(t, await phonePhoto());
    await addRecipe(t, imageId);

    expect(await t.action(internal.dishImages.backfill, {})).toEqual({
      processed: 0,
      failed: 1,
    });
    expect(await files(t)).toEqual([imageId]);
  });
});

describe("studio cutout rendering", () => {
  /** A centered opaque warm disc (bowl) on a transparent RGBA canvas. */
  async function transparentCutout(size = 800) {
    const buf = Buffer.alloc(size * size * 4);
    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.3;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (Math.hypot(x - cx, y - cy) <= r) {
          const i = (y * size + x) * 4;
          buf[i] = 240;
          buf[i + 1] = 238;
          buf[i + 2] = 234;
          buf[i + 3] = 255;
        }
      }
    }
    return new Uint8Array(
      await sharp(buf, { raw: { width: size, height: size, channels: 4 } })
        .png()
        .toBuffer(),
    );
  }

  /** A centered opaque disc on a flat #00D4FF cyan chroma-key JPEG. */
  async function cyanChromaPhoto(size = 480) {
    const buf = Buffer.alloc(size * size * 3);
    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.3;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 3;
        if (Math.hypot(x - cx, y - cy) <= r) {
          buf[i] = 220;
          buf[i + 1] = 180;
          buf[i + 2] = 140;
        } else {
          buf[i] = 0;
          buf[i + 1] = 212;
          buf[i + 2] = 255;
        }
      }
    }
    return new Uint8Array(
      await sharp(buf, { raw: { width: size, height: size, channels: 3 } })
        .jpeg({ quality: 92 })
        .toBuffer(),
    );
  }

  /** RGBA at (x, y) of an encoded image buffer. */
  async function rgbaAt(file: Uint8Array, x: number, y: number) {
    const { data, info } = await sharp(file)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const i = (y * info.width + x) * 4;
    return [data[i], data[i + 1], data[i + 2], data[i + 3]] as const;
  }

  it("produces transparent WebPs with a grounded tabletop alpha shadow from a transparent cutout", async () => {
    const t = setup();
    const raw = await transparentCutout(800);
    const recipeId = await addRecipe(t);
    const imageId = await t.run((ctx) =>
      ctx.storage.store(new Blob([raw], { type: "image/png" })),
    );
    await t.action(internal.dishImages.attach, {
      recipeId,
      imageId,
      isAi: true,
    });

    const recipe = await load(t, recipeId);
    // Raw cutout stays untouched in private storage.
    expect(await bytesOf(t, recipe.imageId!)).toEqual(raw);

    const largest = recipe.imageVariants!.at(-1)!;
    expect(largest.width).toBe(800);
    const webp = await bytesOf(t, largest.id);
    const meta = await sharp(webp).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.hasAlpha).toBe(true);

    // Outer corners stay completely transparent so the site's CSS shows through.
    expect((await rgbaAt(webp, 10, 10))[3]).toBe(0);
    expect((await rgbaAt(webp, 790, 10))[3]).toBe(0);
    // Center of the dish is fully opaque.
    expect((await rgbaAt(webp, 400, 400))[3]).toBe(255);
    // Directly beneath the bottom edge sits a soft tabletop shadow (0 < alpha < 255),
    // while directly above the top rim stays transparent (no floating wall shadow).
    const [, , , belowAlpha] = await rgbaAt(webp, 400, 624);
    const [, , , aboveAlpha] = await rgbaAt(webp, 400, 140);
    expect(belowAlpha).toBeGreaterThan(15);
    expect(belowAlpha).toBeLessThan(220);
    expect(aboveAlpha).toBe(0);
  });

  it("extracts a transparent PNG from a #00D4FF chroma-key fallback and drops the cyan upload", async () => {
    const t = setup();
    const cyan = await cyanChromaPhoto(480);
    const recipeId = await addRecipe(t);
    const uploadId = await upload(t, cyan);
    await t.action(internal.dishImages.attach, {
      recipeId,
      imageId: uploadId,
      isAi: true,
      chromaKey: true,
    });

    const recipe = await load(t, recipeId);
    // Original cyan JPEG was replaced by the extracted transparent PNG.
    expect(recipe.imageId).not.toBe(uploadId);
    expect(await files(t)).not.toContain(uploadId);
    const rawMeta = await sharp(await bytesOf(t, recipe.imageId!)).metadata();
    expect(rawMeta).toMatchObject({ format: "png", hasAlpha: true });

    const webp = await bytesOf(t, recipe.imageVariants![0].id);
    expect((await sharp(webp).metadata()).hasAlpha).toBe(true);
    expect((await rgbaAt(webp, 10, 10))[3]).toBe(0);
    expect((await rgbaAt(webp, 240, 240))[3]).toBe(255);
  });

  it("leaves non-cyan opaque photos untouched even when chromaKey is set", async () => {
    const t = setup();
    const opaque = await phonePhoto(600, 600);
    const recipeId = await addRecipe(t);
    const uploadId = await upload(t, opaque);
    await t.action(internal.dishImages.attach, {
      recipeId,
      imageId: uploadId,
      isAi: true,
      chromaKey: true,
    });

    const recipe = await load(t, recipeId);
    expect(recipe.imageId).toBe(uploadId);
    const webp = await bytesOf(t, recipe.imageVariants![0].id);
    const [r, g, b, a] = await rgbaAt(webp, 10, 10);
    expect(a).toBe(255);
    expect(r).toBeGreaterThan(180);
    expect(g).toBeLessThan(60);
    expect(b).toBeLessThan(60);
  });

  it("does not alter a cook's own transparent PNG upload", async () => {
    const t = setup();
    const raw = await transparentCutout(480);
    const recipeId = await addRecipe(t);
    const imageId = await t.run((ctx) =>
      ctx.storage.store(new Blob([raw], { type: "image/png" })),
    );
    await t.action(internal.dishImages.attach, {
      recipeId,
      imageId,
      isAi: false,
    });
    const recipe = await load(t, recipeId);
    const webp = await bytesOf(t, recipe.imageVariants![0].id);
    // No shadow injected beneath a cook's own photo.
    expect((await rgbaAt(webp, 240, 410))[3]).toBe(0);
  });
});

describe("the push to Convex", () => {
  // Without that, sharp is bundled and the backend does not load.
  it("finds its external packages beside package.json", () => {
    const backend = new URL("../", import.meta.url);
    const config = JSON.parse(
      readFileSync(new URL("convex.json", backend), "utf8"),
    ) as { node: { externalPackages: string[] } };
    for (const name of config.node.externalPackages) {
      expect(existsSync(new URL(`node_modules/${name}`, backend))).toBe(true);
    }
  });
});
