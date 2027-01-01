/**
 * What the photo tests share. The second dot in the name keeps this file out of
 * the push to Convex.
 */
import type { TestConvex } from "convex-test";
import { setTimeout as realDelay } from "node:timers/promises";
import sharp from "sharp";
import { vi } from "vitest";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type schema from "./schema";

type Test = TestConvex<typeof schema>;

/** A photo as a phone takes it: lying on its side, with where it was taken. */
export const phonePhoto = async (width = 1600, height = 1000) =>
  new Uint8Array(
    await sharp({
      create: { width, height, channels: 3, background: "#c81d1f" },
    })
      .withExif({
        IFD0: { Make: "Phone", Copyright: "Cook" },
        IFD3: { GPSLatitudeRef: "N", GPSLatitude: "52/1 31/1 0/1" },
      })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer(),
  );

export const upload = (t: Test, bytes: Uint8Array<ArrayBuffer>) =>
  t.run((ctx) => ctx.storage.store(new Blob([bytes], { type: "image/jpeg" })));

export const addRecipe = (t: Test, imageId?: Id<"_storage">) =>
  t.run((ctx) =>
    ctx.db.insert("recipes", {
      owner: "owner",
      title: "Soup",
      servings: 2,
      ingredients: [{ name: "leek", amount: "1" }],
      steps: [{ text: "Cook.", uses: ["leek"] }],
      tags: [],
      visibility: "public",
      ...(imageId ? { imageId } : {}),
    }),
  );

export const load = async (t: Test, recipeId: Id<"recipes">) =>
  (await t.run((ctx) => ctx.db.get("recipes", recipeId)))!;

/** The ids of all files in Convex storage. */
export const files = async (t: Test) =>
  (await t.run((ctx) => ctx.db.system.query("_storage").collect())).map(
    ({ _id }) => _id,
  );

/** A recipe with a photo made from the cook's own one. */
export async function withPhoto(t: Test) {
  const recipeId = await addRecipe(t);
  const imageId = await upload(t, await phonePhoto());
  const sourceId = await upload(t, await phonePhoto(900, 900));
  await t.action(internal.dishImages.attach, {
    recipeId,
    imageId,
    sourceId,
    isAi: true,
  });
  return { recipeId, imageId, sourceId };
}

/**
 * All the XMP of a file, what its AI note says, and that the file has no other
 * metadata.
 */
export async function noteOf(file: Uint8Array) {
  const { xmp, exif, iptc, icc, orientation } = await sharp(file).metadata();
  const text = xmp?.toString() ?? "";
  const said = (pattern: RegExp) => pattern.exec(text)?.[1];
  return {
    packet: xmp?.toString(),
    sourceType: said(/Iptc4xmpExt:DigitalSourceType="([^"]*)"/),
    credit: said(/photoshop:Credit="([^"]*)"/),
    description: said(/<dc:description>.*?<rdf:li[^>]*>([^<]*)</),
    other: [exif, iptc, icc, orientation].filter(
      (value) => value !== undefined,
    ),
  };
}

const TYPES = "http://cv.iptc.org/newscodes/digitalsourcetype/";

/**
 * The whole XMP a file may hold, written out here so that nothing added to the
 * code that writes it passes unseen.
 */
const packet = (
  sourceType: string,
  description: string,
) => `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"
    xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    Iptc4xmpExt:DigitalSourceType="${TYPES}${sourceType}"
    photoshop:Credit="Saucy Fork">
   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">${description}</rdf:li></rdf:Alt></dc:description>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="r"?>`;
export const GENERATED = {
  packet: packet("trainedAlgorithmicMedia", "AI-generated image by Saucy Fork"),
  sourceType: `${TYPES}trainedAlgorithmicMedia`,
  credit: "Saucy Fork",
  description: "AI-generated image by Saucy Fork",
  other: [],
};
export const EDITED = {
  packet: packet(
    "compositeWithTrainedAlgorithmicMedia",
    "AI-edited photo by Saucy Fork",
  ),
  sourceType: `${TYPES}compositeWithTrainedAlgorithmicMedia`,
  credit: "Saucy Fork",
  description: "AI-edited photo by Saucy Fork",
  other: [],
};
export const NO_NOTE = {
  packet: undefined,
  sourceType: undefined,
  credit: undefined,
  description: undefined,
  other: [],
};

/** GPT Image as treg answers when all goes well. */
export const gptImageAnswers =
  (picture: Uint8Array<ArrayBuffer>) =>
  async (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url.includes("reapi.image-gen")) {
      return Response.json({ id: "task1", status: "queued" });
    }
    if (url.includes("reapi.tasks.get")) {
      const output = { image_urls: ["https://images.test/result.jpg"] };
      return Response.json({ id: "task1", status: "completed", output });
    }
    return new Response(picture, {
      headers: { "Content-Type": "image/jpeg" },
    });
  };

/**
 * Lets the fake clock run until `work` is done, `step` milliseconds at a time.
 * A smaller step leaves more real time before a request counts as hanging.
 */
export async function runClock<T>(
  work: () => T | Promise<T>,
  step = 1000,
): Promise<T> {
  let done = false;
  const result = Promise.resolve(work()).finally(() => (done = true));
  result.catch(() => {});
  while (!done) {
    await vi.advanceTimersByTimeAsync(step);
    // Real time for what is not faked, like the work on the pictures. The
    // fake clock must not run far ahead of it.
    await realDelay(5);
  }
  return await result;
}

/**
 * Runs `work` with a fake clock, so that the waiting between two questions for
 * a picture takes no time.
 */
export async function fastForward<T>(work: () => T | Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  try {
    return await runClock(work);
  } finally {
    vi.useRealTimers();
  }
}
