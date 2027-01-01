// @vitest-environment node
/// <reference types="vite/client" />
/** Photos with R2 set up. Without it, see dishImages.test.ts. */
import actionRetrier from "@convex-dev/action-retrier/test";
import r2 from "@convex-dev/r2/test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { convexTest } from "convex-test";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import app from "./convex.config";
import {
  addRecipe,
  EDITED,
  files,
  noteOf,
  load,
  phonePhoto,
  upload,
  withPhoto,
  fastForward,
  gptImageAnswers,
} from "./photos.test-helpers";
import schema from "./schema";

const modules = import.meta.glob("./**/*.*s");

// convex.config.ts is read for how it mounts R2. Outside the Convex runtime a
// component's definition cannot be installed, so these stand in for them.
const definition = vi.hoisted(() => (name: string) => ({
  default: { componentDefinitionPath: name, defaultName: name },
}));
vi.mock("@convex-dev/r2/convex.config.js", () => definition("r2"));
vi.mock("@convex-dev/rate-limiter/convex.config.js", () =>
  definition("rateLimiter"),
);
vi.mock("@convex-dev/static-hosting/convex.config", () =>
  definition("staticHosting"),
);

const PUBLIC_URL = "https://photos.example.test";
const SECRET = "the-secret-access-key";

/** The headers and own metadata of each object, as R2 keeps them. */
type Headers = {
  ContentType?: string;
  CacheControl?: string;
  Metadata?: Record<string, string>;
};
const headers = new Map<string, Headers>();

/** What the fake R2 holds: "bucket/key" to the bytes. */
const objects = new Map<string, Uint8Array>();
/** Set to make uploads to one bucket fail. */
let broken: string | null = null;

const keys = (bucket: string) =>
  [...objects.keys()]
    .filter((name) => name.startsWith(`${bucket}/`))
    .map((name) => name.slice(bucket.length + 1))
    .sort();

/** Stands in for R2: the commands that are sent. */
const fakeSend = async (command: unknown) => {
  const { input } = command as PutObjectCommand;
  const { Bucket, Key, Body, ContentType, CacheControl, Metadata } = input;
  const name = `${Bucket}/${Key}`;
  if (command instanceof PutObjectCommand) {
    if (Bucket === broken) throw new Error("R2 is down");
    objects.set(name, Body as Uint8Array);
    headers.set(name, { ContentType, CacheControl, Metadata });
  } else if (command instanceof CopyObjectCommand) {
    if (Bucket === broken) throw new Error("R2 is down");
    // A copy onto itself, which R2 allows only with new metadata.
    expect(command.input.CopySource).toBe(name);
    expect(command.input.MetadataDirective).toBe("REPLACE");
    if (!objects.has(name)) throw new Error("No such object");
    // What is not given is dropped.
    headers.set(name, { ContentType, CacheControl, Metadata });
  } else if (command instanceof DeleteObjectCommand) {
    objects.delete(name);
    headers.delete(name);
  } else if (command instanceof HeadObjectCommand) {
    if (!objects.has(name)) throw new Error("No such object");
    return { ...headers.get(name) };
  } else {
    throw new Error("Unexpected R2 command");
  }
  return {};
};

const R2_VARIABLES = {
  R2_ENDPOINT: "https://account.r2.example.test",
  R2_ACCESS_KEY_ID: "key-id",
  R2_SECRET_ACCESS_KEY: SECRET,
  R2_PUBLIC_BUCKET: "shown",
  R2_PRIVATE_BUCKET: "kept",
  R2_PUBLIC_URL: `${PUBLIC_URL}/`,
};

const setR2 = (on: boolean) => {
  for (const [name, value] of Object.entries(R2_VARIABLES)) {
    vi.stubEnv(name, on ? value : "");
  }
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  objects.clear();
  headers.clear();
  broken = null;
  vi.stubEnv("OWNER_WORKOS_USER_ID", "user_owner");
  setR2(true);
  vi.spyOn(S3Client.prototype, "send").mockImplementation(fakeSend as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

type Handler = (...args: unknown[]) => unknown;

/**
 * `convex-test` has one environment for all components. So each function of a
 * mount gets the bucket that convex.config.ts binds to it, while it starts.
 */
function inBucket(lib: Record<string, unknown>, bucket: string) {
  return Object.fromEntries(
    Object.entries(lib).map(([name, fn]) => {
      const original = fn as Handler & { _handler?: Handler };
      const handler = original._handler;
      if (!handler) return [name, original];
      const bound = Object.assign(
        (...args: unknown[]) => original(...args),
        original,
      );
      // What `convex-test` calls.
      bound._handler = (...args) => {
        vi.stubEnv("R2_BUCKET", bucket);
        const result = handler(...args);
        vi.stubEnv("R2_BUCKET", "");
        return result;
      };
      return [name, bound];
    }),
  );
}

/** The env each mount of the R2 component gets in convex.config.ts. */
const mounts = (
  app as unknown as {
    _childComponents: [string, unknown, Record<string, unknown>][];
  }
)._childComponents.filter(([name]) => name.startsWith("r2"));

const setup = () => {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  for (const [name, , env] of mounts) {
    const variable = (env.R2_BUCKET as { __envVarRef: string }).__envVarRef;
    const bucket = R2_VARIABLES[variable as keyof typeof R2_VARIABLES];
    t.registerComponent(
      name,
      r2.schema,
      Object.fromEntries(
        Object.entries(r2.modules).map(([path, load]) => [
          path,
          path.endsWith("/lib.ts")
            ? async () =>
                inBucket((await load()) as Record<string, unknown>, bucket)
            : load,
        ]),
      ),
    );
    actionRetrier.register(t, `${name}/actionRetrier`);
  }
  return t;
};
type Test = ReturnType<typeof setup>;

/** Deletions in R2 run after the mutation that asked for them. */
const settle = (t: Test) => t.finishAllScheduledFunctions(vi.runAllTimers);

/** Everything the public can ask about a recipe. */
async function publicAnswers(t: Test, recipeId: Id<"recipes">) {
  const owner = t.withIdentity({ subject: "user_owner" });
  return JSON.stringify([
    await t.query(api.site.cookbook, {}),
    await t.query(api.site.recipe, { recipeId }),
    await owner.query(api.reviews.comments, {
      recipeId,
      paginationOpts: { numItems: 10, cursor: null },
    }),
    await owner.query(api.reviews.mine, { recipeId }),
    await owner.query(api.accounts.me, {}),
  ]);
}

/** What the component's retriers wrote to the database. */
async function retriedCalls(t: Test) {
  const { runInComponent } = t as unknown as {
    runInComponent: (
      path: string,
      handler: (ctx: QueryCtx) => Promise<unknown[]>,
    ) => Promise<unknown[]>;
  };
  const rows = await Promise.all(
    mounts.map(([name]) =>
      runInComponent(`${name}/actionRetrier`, (ctx) =>
        ctx.db.query("runs" as never).collect(),
      ),
    ),
  );
  return rows.flat();
}

describe("a photo with R2", () => {
  it("is shown from below the public address", async () => {
    const t = setup();
    const { recipeId } = await withPhoto(t);
    const { r2Image } = await load(t, recipeId);
    const urls = r2Image!.variants.map(({ key }) => `${PUBLIC_URL}/${key}`);

    const shown = await t.query(api.site.recipe, { recipeId });
    expect(shown?.image?.sources.map(({ url }) => url)).toEqual(urls);
    expect(shown?.image?.sources.map(({ width }) => width)).toEqual([
      480, 800, 1000,
    ]);
    expect(shown?.image?.url).toBe(urls.at(-1));
    const [dish] = await t.query(api.site.cookbook, {});
    expect(dish?.image?.url).toBe(urls.at(-1));
  });

  it("keeps the raw files in the private bucket only", async () => {
    const t = setup();
    const { recipeId } = await withPhoto(t);
    const { r2Image, imageId, imageSourceId, imageVariants } = await load(
      t,
      recipeId,
    );
    const { raw, source, variants } = r2Image!;

    expect(keys("kept")).toEqual([raw, source!].sort());
    expect(keys("shown")).toEqual(variants.map(({ key }) => key).sort());
    for (const key of keys("shown")) {
      const made = await sharp(objects.get(`shown/${key}`)).metadata();
      expect(made.format).toBe("webp");
    }
    // Nothing stays in Convex, which would serve it from there.
    expect([imageId, imageSourceId, imageVariants]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(await files(t)).toEqual([]);

    const sent = await publicAnswers(t, recipeId);
    for (const secret of [raw, source!, "kept"]) {
      expect(sent).not.toContain(secret);
    }
  });

  it("is not kept for long by a shared cache", async () => {
    const t = setup();
    await withPhoto(t);
    for (const key of keys("shown")) {
      expect(headers.get(`shown/${key}`)?.CacheControl).toBe(
        "public, max-age=31536000, s-maxage=86400",
      );
    }
  });

  it("is deleted without the secret key getting into the database", async () => {
    const t = setup();
    const { recipeId } = await withPhoto(t);
    await t.mutation(internal.kitchen.remove, { recipeId });
    await settle(t);

    const calls = await retriedCalls(t);
    // Raw photo, source and three variants.
    expect(calls).toHaveLength(5);
    expect(JSON.stringify(calls)).not.toContain(SECRET);
    expect(JSON.stringify(calls)).not.toContain(R2_VARIABLES.R2_ACCESS_KEY_ID);
  });

  it("goes to R2 when it is generated", async () => {
    vi.stubEnv("TREG_TOKEN", "token");
    vi.spyOn(globalThis, "fetch").mockImplementation(
      gptImageAnswers(await phonePhoto(1024, 1024)),
    );
    const t = setup();
    const recipeId = await addRecipe(t);
    const response = await fastForward(() =>
      t.withIdentity({ subject: "user_owner" }).fetch("/product-photo", {
        method: "POST",
        body: JSON.stringify({ recipeId, ingredients: ["leek"] }),
      }),
    );

    expect(response.status).toBe(200);
    expect((await load(t, recipeId)).r2Image?.variants).toHaveLength(3);
    expect(await files(t)).toEqual([]);
  });

  it("leaves nothing behind when it is replaced", async () => {
    const t = setup();
    const { recipeId } = await withPhoto(t);
    await t.action(internal.dishImages.attach, {
      recipeId,
      imageId: await upload(t, await phonePhoto(500, 500)),
      isAi: false,
    });
    await settle(t);

    const { r2Image } = await load(t, recipeId);
    expect(r2Image?.source).toBeUndefined();
    expect(keys("kept")).toEqual([r2Image!.raw]);
    expect(keys("shown")).toEqual(
      r2Image!.variants.map(({ key }) => key).sort(),
    );
  });

  it("leaves nothing behind when the recipe is deleted", async () => {
    const t = setup();
    const { recipeId } = await withPhoto(t);
    await t.mutation(internal.kitchen.remove, { recipeId });
    await settle(t);
    expect([...objects.keys()]).toEqual([]);
  });

  it("leaves nothing behind when an upload fails", async () => {
    const t = setup();
    const { recipeId } = await withPhoto(t);
    const before = [...objects.keys()].sort();
    // After the raw files arrived.
    broken = "shown";
    await expect(
      t.action(internal.dishImages.attach, {
        recipeId,
        imageId: await upload(t, await phonePhoto(500, 500)),
        isAi: false,
      }),
    ).rejects.toThrow("R2 is down");
    await settle(t);

    expect([...objects.keys()].sort()).toEqual(before);
    expect(await files(t)).toEqual([]);
  });

  it("is refused when R2 is only partly set up", async () => {
    vi.stubEnv("R2_PRIVATE_BUCKET", "");
    const t = setup();
    const recipeId = await addRecipe(t);
    await expect(
      t.action(internal.dishImages.attach, {
        recipeId,
        imageId: await upload(t, await phonePhoto()),
        isAi: false,
      }),
    ).rejects.toThrow("R2_PRIVATE_BUCKET");
    expect([...objects.keys()]).toEqual([]);
    expect(await files(t)).toEqual([]);
  });
});

describe("the AI note in R2", () => {
  const shownNotes = () =>
    Promise.all(
      keys("shown").map((key) => noteOf(objects.get(`shown/${key}`)!)),
    );

  /** Signed URLs name the bucket as host or first part of the path. */
  const download = async (input: string | URL | Request) => {
    const { hostname, pathname } = new URL(input as string);
    const path = decodeURIComponent(pathname.slice(1));
    const bucket = hostname.split(".")[0];
    const name = ["shown", "kept"].includes(bucket)
      ? `${bucket}/${path}`
      : path;
    const found = objects.get(name);
    return found
      ? new Response(found as Uint8Array<ArrayBuffer>)
      : new Response(null, { status: 404 });
  };

  it("is added to old variants once, raw files stay", async () => {
    const t = setup();
    const { recipeId } = await withPhoto(t);
    const { r2Image } = await load(t, recipeId);
    expect(await shownNotes()).toEqual([EDITED, EDITED, EDITED]);
    // As they were made before there was a note.
    for (const key of keys("shown")) {
      const bytes = objects.get(`shown/${key}`)!;
      objects.set(`shown/${key}`, await sharp(bytes).webp().toBuffer());
    }
    const kept = keys("kept").map((key) => [key, objects.get(`kept/${key}`)]);
    vi.spyOn(globalThis, "fetch").mockImplementation(download);

    expect(await t.action(internal.dishImages.addAiNotes, {})).toEqual({
      remade: 1,
      failed: 0,
    });
    await settle(t);
    expect(await shownNotes()).toEqual([EDITED, EDITED, EDITED]);
    const after = (await load(t, recipeId)).r2Image!;
    for (const { key } of after.variants) {
      expect(headers.get(`shown/${key}`)?.Metadata).toEqual({
        "recipe-id": recipeId,
      });
    }
    expect(after.raw).toBe(r2Image!.raw);
    expect(after.source).toBe(r2Image!.source);
    expect(keys("shown")).toEqual(after.variants.map(({ key }) => key).sort());
    for (const { key } of r2Image!.variants) {
      expect(keys("shown")).not.toContain(key);
    }
    expect(
      keys("kept").map((key) => [key, objects.get(`kept/${key}`)]),
    ).toEqual(kept);

    expect(await t.action(internal.dishImages.addAiNotes, {})).toEqual({
      remade: 0,
      failed: 0,
    });
  });

  it("leaves the old variants when an upload fails", async () => {
    const t = setup();
    await withPhoto(t);
    for (const key of keys("shown")) {
      const bytes = objects.get(`shown/${key}`)!;
      objects.set(`shown/${key}`, await sharp(bytes).webp().toBuffer());
    }
    const before = [...objects.keys()].sort();
    vi.spyOn(globalThis, "fetch").mockImplementation(download);
    broken = "shown";

    expect(await t.action(internal.dishImages.addAiNotes, {})).toEqual({
      remade: 0,
      failed: 1,
    });
    await settle(t);
    expect([...objects.keys()].sort()).toEqual(before);
  });
});

/** Of every object in R2. */
const metadata = () =>
  [...objects.keys()].map((name) => headers.get(name)?.Metadata);

describe("the recipe id on R2 objects", () => {
  it("is the only own metadata of a new photo", async () => {
    const t = setup();
    const { recipeId } = await withPhoto(t);
    // Raw photo, source and three variants.
    expect(metadata()).toEqual(Array(5).fill({ "recipe-id": recipeId }));
  });

  /** As they were uploaded before they got the id. */
  const untag = () => {
    for (const held of headers.values()) delete held.Metadata;
  };
  const snapshot = () =>
    [...objects].map(([name, bytes]) => {
      const { ContentType, CacheControl } = headers.get(name)!;
      return { name, bytes, ContentType, CacheControl };
    });

  it("is added to old objects once, all else stays", async () => {
    const t = setup();
    const { recipeId } = await withPhoto(t);
    const bare = await addRecipe(t);
    untag();
    const before = snapshot();
    const send = vi.spyOn(S3Client.prototype, "send");
    const copies = () =>
      send.mock.calls.filter(([c]) => c instanceof CopyObjectCommand).length;

    expect(await t.action(internal.dishImages.addRecipeIds, {})).toEqual({
      tagged: 5,
      failed: 0,
    });
    expect(metadata()).toEqual(Array(5).fill({ "recipe-id": recipeId }));
    expect(metadata()).not.toContainEqual({ "recipe-id": bare });
    expect(snapshot()).toEqual(before);
    for (const { name, ContentType } of before) {
      expect(ContentType).toBe(
        name.startsWith("shown/") ? "image/webp" : "image/jpeg",
      );
    }

    expect(await t.action(internal.dishImages.addRecipeIds, {})).toEqual({
      tagged: 0,
      failed: 0,
    });
    expect(copies()).toBe(5);

    // The component still knows them, so they can be deleted.
    await t.mutation(internal.kitchen.remove, { recipeId });
    await settle(t);
    expect([...objects.keys()]).toEqual([]);
  });

  it("is added on the next run to what failed", async () => {
    const t = setup();
    await withPhoto(t);
    untag();
    broken = "shown";
    expect(await t.action(internal.dishImages.addRecipeIds, {})).toEqual({
      tagged: 2,
      failed: 3,
    });
    broken = null;
    expect(await t.action(internal.dishImages.addRecipeIds, {})).toEqual({
      tagged: 3,
      failed: 0,
    });
  });
});

describe("the move to R2", () => {
  /** As the app stored photos before R2 was set up. */
  async function inConvex(t: Test) {
    setR2(false);
    const { recipeId } = await withPhoto(t);
    setR2(true);
    return recipeId;
  }

  it("copies the files, deletes them in Convex and can run again", async () => {
    const t = setup();
    const recipeId = await inConvex(t);
    const bare = await addRecipe(t, await upload(t, await phonePhoto()));
    expect(await files(t)).toHaveLength(6);

    expect(await t.action(internal.dishImages.migrateToR2, {})).toEqual({
      moved: 2,
      failed: 0,
    });
    expect(await files(t)).toEqual([]);
    expect(keys("kept")).toHaveLength(3);
    expect(keys("shown")).toHaveLength(6);
    for (const id of [recipeId, bare]) {
      const shown = await t.query(api.site.recipe, { recipeId: id });
      expect(shown?.image?.url).toContain(`${PUBLIC_URL}/`);
      expect(shown?.image?.sources).toHaveLength(3);
    }
    expect((await load(t, recipeId)).imageIsAi).toBe(true);
    for (const id of [recipeId, bare]) {
      const { raw, variants } = (await load(t, id)).r2Image!;
      for (const name of [
        `kept/${raw}`,
        ...variants.map(({ key }) => `shown/${key}`),
      ]) {
        expect(headers.get(name)?.Metadata).toEqual({ "recipe-id": id });
      }
    }

    const after = [...objects.keys()].sort();
    expect(await t.action(internal.dishImages.migrateToR2, {})).toEqual({
      moved: 0,
      failed: 0,
    });
    await settle(t);
    expect([...objects.keys()].sort()).toEqual(after);
  });

  it("keeps a file two recipes share until both have it", async () => {
    const t = setup();
    const imageId = await upload(t, await phonePhoto());
    await addRecipe(t, imageId);
    await addRecipe(t, imageId);

    expect(await t.action(internal.dishImages.migrateToR2, {})).toEqual({
      moved: 2,
      failed: 0,
    });
    expect(await files(t)).toEqual([]);
  });

  it("keeps the photo in Convex when R2 fails", async () => {
    const t = setup();
    const recipeId = await inConvex(t);
    const before = await files(t);
    broken = "shown";

    expect(await t.action(internal.dishImages.migrateToR2, {})).toEqual({
      moved: 0,
      failed: 1,
    });
    await settle(t);
    expect([...objects.keys()]).toEqual([]);
    expect(await files(t)).toEqual(before);
    expect((await load(t, recipeId)).r2Image).toBeUndefined();
  });

  it("does nothing without R2", async () => {
    setR2(false);
    const t = setup();
    await expect(t.action(internal.dishImages.migrateToR2, {})).rejects.toThrow(
      "R2",
    );
  });
});
