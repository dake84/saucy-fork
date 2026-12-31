/**
 * What the photo tests share. The second dot in the name keeps this file out of
 * the push to Convex.
 */
import type { TestConvex } from "convex-test";
import sharp from "sharp";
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
