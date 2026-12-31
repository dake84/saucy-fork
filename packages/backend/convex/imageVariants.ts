"use node";
/** Turns a raw photo into the files the pages show. */
import sharp from "sharp";

/** A phone shows a tile about 800 pixels wide, the recipe header up to 1200. */
const VARIANT_WIDTHS = [480, 800, 1200];
const QUALITY = 78;
/** Far beyond a phone photo, small enough for the memory of an action. */
const MAX_PIXELS = 50_000_000;
const RAW_FORMATS = new Set(["jpeg", "png", "webp"]);

/**
 * WebP in several widths, narrowest first, never wider than the raw photo. The
 * photo is turned as its EXIF says, then all metadata is left out.
 */
export async function makeVariants(
  raw: Uint8Array,
): Promise<{ width: number; data: Uint8Array<ArrayBuffer> }[]> {
  const image = sharp(raw, { limitInputPixels: MAX_PIXELS });
  const { format } = await image.metadata();
  if (!format || !RAW_FORMATS.has(format)) {
    throw new Error(`Unsupported image format: ${format ?? "unknown"}`);
  }
  const variants: { width: number; data: Uint8Array<ArrayBuffer> }[] = [];
  for (const wanted of VARIANT_WIDTHS) {
    const { data, info } = await image
      .clone()
      .autoOrient()
      .resize({ width: wanted, withoutEnlargement: true })
      .webp({ quality: QUALITY })
      .toBuffer({ resolveWithObject: true });
    // A small photo gives the same file for every width beyond its own.
    if (variants.at(-1)?.width === info.width) break;
    variants.push({ width: info.width, data: new Uint8Array(data) });
  }
  return variants;
}
