"use node";
/** Turns a raw photo into the files the pages show. */
import sharp from "sharp";
import type { PhotoGround } from "./dishPhotoPrompt";
import { composeStudioDish } from "./studioBackdrop";

/** A phone shows a tile about 800 pixels wide, the recipe header up to 1200. */
const VARIANT_WIDTHS = [480, 800, 1200];
const QUALITY = 78;
/** Far beyond a phone photo, small enough for the memory of an action. */
const MAX_PIXELS = 50_000_000;
const RAW_FORMATS = new Set(["jpeg", "png", "webp"]);

/** A picture made from nothing, or one AI made from the cook's own photo. */
export type AiNote = "generated" | "edited";

/** IPTC's digital source types and what each says in words. */
const AI_NOTES = {
  generated: {
    sourceType: "trainedAlgorithmicMedia",
    description: "AI-generated image by Saucy Fork",
  },
  edited: {
    sourceType: "compositeWithTrainedAlgorithmicMedia",
    description: "AI-edited photo by Saucy Fork",
  },
};

/** Undefined for a photo without AI, which gets no note. */
export const aiNoteOf = (
  isAi: boolean | undefined,
  hasSource: boolean,
): AiNote | undefined => (isAi ? aiNoteFor(hasSource) : undefined);

/** The note of a picture that AI made, from the cook's own photo or not. */
export const aiNoteFor = (hasSource: boolean): AiNote =>
  hasSource ? "edited" : "generated";

/** The note as XMP. Nothing personal goes in here, and no prompt. */
function xmpOf(note: AiNote) {
  const { sourceType, description } = AI_NOTES[note];
  return `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"
    xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/${sourceType}"
    photoshop:Credit="Saucy Fork">
   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">${description}</rdf:li></rdf:Alt></dc:description>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="r"?>`;
}

/** Whether a file already carries this note. */
export async function hasAiNote(file: Uint8Array, note: AiNote) {
  const { xmp } = await sharp(file).metadata();
  return xmp?.toString() === xmpOf(note);
}

function openRaw(raw: Uint8Array) {
  return sharp(raw, { limitInputPixels: MAX_PIXELS });
}

async function formatOf(image: ReturnType<typeof openRaw>) {
  const { format } = await image.metadata();
  if (!format || !RAW_FORMATS.has(format)) {
    throw new Error(`Unsupported image format: ${format ?? "unknown"}`);
  }
  return format;
}

/** The same picture in the same format, turned upright, without metadata. */
export async function withoutMetadata(
  raw: Uint8Array,
): Promise<{ data: Uint8Array<ArrayBuffer>; type: string }> {
  const image = openRaw(raw);
  const format = await formatOf(image);
  const data = await image.autoOrient().toBuffer();
  return { data: new Uint8Array(data), type: `image/${format}` };
}

/**
 * WebP in several widths, narrowest first, never wider than the raw photo. The
 * photo is turned as its EXIF says, then all its metadata is left out. With a
 * `ground`, a transparent cutout is first composited onto that Saucy Fork
 * studio backdrop with directional lighting and a cast shadow. With a `note`,
 * each file says in XMP that AI made it.
 */
export async function makeVariants(
  raw: Uint8Array,
  note?: AiNote,
  ground?: PhotoGround,
): Promise<{ width: number; data: Uint8Array<ArrayBuffer> }[]> {
  await formatOf(openRaw(raw));
  const composited = ground ? await composeStudioDish(raw, ground) : null;
  const image = openRaw(composited ?? raw);
  const variants: { width: number; data: Uint8Array<ArrayBuffer> }[] = [];
  for (const wanted of VARIANT_WIDTHS) {
    const resized = image
      .clone()
      .autoOrient()
      .resize({ width: wanted, withoutEnlargement: true })
      .webp({ quality: QUALITY });
    if (note) resized.withXmp(xmpOf(note));
    const { data, info } = await resized.toBuffer({ resolveWithObject: true });
    // A small photo gives the same file for every width beyond its own.
    if (variants.at(-1)?.width === info.width) break;
    variants.push({ width: info.width, data: new Uint8Array(data) });
  }
  return variants;
}
