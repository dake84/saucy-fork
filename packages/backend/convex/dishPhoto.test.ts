// @vitest-environment node
/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addRecipe,
  fastForward,
  files,
  gptImageAnswers,
  load,
  phonePhoto,
  upload,
} from "./photos.test-helpers";
import schema from "./schema";
import { internal } from "./_generated/api";

const modules = import.meta.glob("./**/*.*s");

const setup = () => {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
};

type Fake = (
  url: string,
) => Promise<Response | undefined> | Response | undefined;
type Call = { url: string; body: string };

let picture: Uint8Array<ArrayBuffer>;
let calls: Call[];

/** Stands in for treg. `fake` answers what should not go well. */
function treg(fake: Fake = () => undefined) {
  const well = gptImageAnswers(picture);
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url, body: (init?.body as string | undefined) ?? "" });
    return (
      (await fake(url)) ??
      (url.includes("google-ai")
        ? Response.json({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: "image/jpeg",
                        data: Buffer.from(picture).toString("base64"),
                      },
                    },
                  ],
                },
              },
            ],
          })
        : well(url))
    );
  });
}

const started = () => calls.filter(({ url }) => url.includes("gpt-image"));
const nanoBanana = () => calls.filter(({ url }) => url.includes("google-ai"));

const refused: Fake = (url) =>
  url.includes("gpt-image")
    ? new Response("no credit", { status: 402 })
    : undefined;
const failed: Fake = (url) =>
  url.includes("tasks.get")
    ? Response.json({ id: "task1", status: "failed" })
    : undefined;
const neverDone: Fake = (url) =>
  url.includes("tasks.get")
    ? Response.json({ id: "task1", status: "processing" })
    : undefined;
const hanging: Fake = (url) =>
  url.includes("gpt-image") ? new Promise<Response>(() => {}) : undefined;

/** Asks for a photo as the owner, optionally with the cook's own one. */
async function generate({ own = false, body = {}, t = setup() } = {}) {
  const recipeId = await addRecipe(t);
  const sourceImage = own
    ? {
        mimeType: "image/jpeg",
        data: Buffer.from(await phonePhoto(800, 800)).toString("base64"),
      }
    : undefined;
  const response = await fastForward(() =>
    t.withIdentity({ subject: "user_owner" }).fetch("/product-photo", {
      method: "POST",
      body: JSON.stringify({
        recipeId,
        ingredients: ["leek"],
        sourceImage,
        ...body,
      }),
    }),
  );
  return { t, response, recipe: await load(t, recipeId) };
}

/** Only the recipe's photos are left: no copy and no other upload. */
async function expectNoCopy({
  t,
  recipe,
}: Awaited<ReturnType<typeof generate>>) {
  const kept = [
    recipe.imageId,
    recipe.imageSourceId,
    ...(recipe.imageVariants ?? []).map(({ id }) => id),
  ].filter((id) => id !== undefined);
  expect((await files(t)).sort()).toEqual(kept.sort());
}

beforeEach(async () => {
  calls = [];
  picture = await phonePhoto(1024, 1024);
  vi.stubEnv("OWNER_WORKOS_USER_ID", "user_owner");
  vi.stubEnv("TREG_TOKEN", "token");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("a dish photo", () => {
  it.each([false, true])(
    "comes from GPT Image alone (own photo: %s)",
    async (own) => {
      vi.stubEnv("PREMIUM_WORKOS_USER_IDS", "user_owner");
      const t = setup();
      let filesAtStart = 0;
      treg(async (url) => {
        if (url.includes("gpt-image")) filesAtStart = (await files(t)).length;
        return undefined;
      });
      const made = await generate({ own, t });
      // The cook's photo and the copy whose address the provider gets.
      expect(filesAtStart).toBe(own ? 2 : 0);

      expect(made.response.status).toBe(200);
      expect(made.recipe.imageIsAi).toBe(true);
      expect(["yolk", "chilli", "white"]).toContain(made.recipe.imageGround);
      expect(nanoBanana()).toEqual([]);
      expect(started()).toHaveLength(1);
      const { image_urls, prompt, ...rest } = JSON.parse(started()[0].body);
      expect(rest).toEqual({
        model: "gpt-image-2.5-flare-official",
        size: "1024x1024",
        quality: "medium",
        background: "transparent",
        n: 1,
      });
      expect(prompt).toContain("leek");
      expect(prompt).toContain("completely transparent background");
      if (own) {
        expect(image_urls).toHaveLength(1);
      } else {
        expect(image_urls).toBeUndefined();
      }
      await expectNoCopy(made);
    },
  );

  it("gives the provider a copy that says nothing about the cook", async () => {
    const t = setup();
    const sourceId = await upload(t, await phonePhoto(800, 500));
    const copyId = await t.action(internal.dishImages.providerCopy, {
      sourceId,
    });
    const copy = await t.run(async (ctx) =>
      (await ctx.storage.get(copyId))!.arrayBuffer(),
    );

    const { exif, xmp, iptc, orientation, width, height } =
      await sharp(copy).metadata();
    expect([exif, xmp, iptc, orientation]).toEqual(Array(4).fill(undefined));
    // Turned as the EXIF of the upload said, before it was dropped.
    expect([width, height]).toEqual([500, 800]);
  });

  it("deletes the copy later if it could not do so itself", async () => {
    const t = setup();
    treg();
    await generate({ own: true, t });
    const scheduled = await t.run((ctx) =>
      ctx.db.system.query("_scheduled_functions").collect(),
    );
    const drop = scheduled.find(({ name }) => name === "dishPhoto:dropCopy")!;
    expect(drop.scheduledTime - drop._creationTime).toBeLessThanOrEqual(
      10 * 60_000,
    );

    const copyId = await upload(t, picture);
    await t.mutation(internal.dishPhoto.dropCopy, { copyId });
    expect(await files(t)).not.toContain(copyId);
    // Gone already, as it mostly is.
    await t.mutation(internal.dishPhoto.dropCopy, { copyId });
  });

  it.each([
    ["user_owner", 1],
    ["user_other", 0],
  ])(
    "falls back for a new dish if the cook who saved it is premium (%s)",
    async (premium, fallbacks) => {
      vi.stubEnv("PREMIUM_WORKOS_USER_IDS", premium);
      treg(refused);
      const t = setup();
      await fastForward(async () => {
        await t
          .withIdentity({ subject: "user_owner" })
          .mutation(internal.kitchen.saveRecipe, {
            recipe: {
              title: "Leek soup",
              servings: 2,
              ingredients: [{ name: "leek", amount: "1" }],
              steps: [{ text: "Cook.", uses: ["leek"] }],
            },
            minutes: 10,
            talk: [],
          });
        await t.finishAllScheduledFunctions(vi.runAllTimers);
      });
      expect(nanoBanana()).toHaveLength(fallbacks);
    },
  );

  it("is asked for again after a passing problem", async () => {
    let asked = 0;
    treg((url) =>
      url.includes("tasks.get") && asked++ === 0
        ? new Response("busy", { status: 503 })
        : undefined,
    );
    const { response } = await generate();
    expect(response.status).toBe(200);
    expect(started()).toHaveLength(1);
  });

  it.each([
    ["is refused", refused],
    ["fails", failed],
    ["takes too long", neverDone],
    ["hangs", hanging],
  ])("falls back for premium cooks if GPT Image %s", async (_, fake) => {
    vi.stubEnv("PREMIUM_WORKOS_USER_IDS", "user_other, user_owner");
    treg(fake);
    const made = await generate({ own: true });

    expect(made.response.status).toBe(200);
    expect(made.recipe.imageId).toBeDefined();
    expect(made.recipe.imageGround).toBeUndefined();
    expect(nanoBanana()).toHaveLength(1);
    const [text, photo] = JSON.parse(nanoBanana()[0].body).contents[0].parts;
    expect(JSON.parse(started()[0].body).prompt).toContain(
      "completely transparent background",
    );
    expect(text.text).not.toContain("completely transparent background");
    expect(text.text).toContain("studio surface");
    expect(photo.inlineData.mimeType).toBe("image/jpeg");
    await expectNoCopy(made);
  });

  it.each([
    ["is refused", refused, undefined],
    ["fails", failed, "user_other"],
    ["takes too long", neverDone, "user_own"],
    ["hangs", hanging, ""],
  ])("has no fallback for others if GPT Image %s", async (_, fake, premium) => {
    vi.stubEnv("PREMIUM_WORKOS_USER_IDS", premium);
    treg(fake);
    // What the client says about itself counts for nothing.
    const made = await generate({ own: true, body: { premium: true } });

    expect(made.response.status).toBe(502);
    expect(nanoBanana()).toEqual([]);
    expect(made.recipe.imageId).toBeUndefined();
    expect(await files(made.t)).toEqual([]);
  });

  it("is not attached if the fallback fails too", async () => {
    vi.stubEnv("PREMIUM_WORKOS_USER_IDS", "user_owner");
    treg((url) =>
      url.includes("treg.to")
        ? new Response("down", { status: 500 })
        : undefined,
    );
    const made = await generate({ own: true });

    expect(made.response.status).toBe(502);
    expect(nanoBanana()).toHaveLength(1);
    expect(made.recipe.imageId).toBeUndefined();
    expect(await files(made.t)).toEqual([]);
  });
});
