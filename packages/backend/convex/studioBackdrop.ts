"use node";
/**
 * Composites a transparent dish cutout (RGBA PNG) onto a Saucy Fork sunlit
 * studio backdrop with a 45-degree directional cast shadow and tight contact
 * shadow derived directly from the vessel's alpha mask.
 */
import sharp from "sharp";
import type { PhotoGround } from "./dishPhotoPrompt";

type Rgb = readonly [number, number, number];

interface StudioPalette {
  hex: Rgb;
  light: Rgb;
  dark: Rgb;
  shadow: Rgb;
  castOpacity: number;
  contactOpacity: number;
}

const STUDIO_PALETTES: Record<PhotoGround, StudioPalette> = {
  yolk: {
    hex: [255, 198, 41],
    light: [255, 212, 82],
    dark: [229, 166, 13],
    // Warm amber-brown shadow avoids muddy olive tones on yellow.
    shadow: [92, 50, 0],
    castOpacity: 0.44,
    contactOpacity: 0.54,
  },
  chilli: {
    hex: [200, 29, 31],
    light: [220, 46, 48],
    dark: [158, 17, 19],
    // Deep crimson shadow keeps the red backdrop rich.
    shadow: [52, 4, 6],
    castOpacity: 0.5,
    contactOpacity: 0.58,
  },
  white: {
    hex: [244, 243, 240],
    light: [251, 250, 248],
    dark: [224, 221, 214],
    // Warm studio charcoal shadow on off-white.
    shadow: [40, 35, 30],
    castOpacity: 0.25,
    contactOpacity: 0.38,
  },
};

/** Same pixel bound as `imageVariants.ts`. */
const MAX_PIXELS = 50_000_000;
const MAX_CANVAS = 1200;
const EXTRUSION_STEPS = 28;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clampByte = (value: number) =>
  value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

/**
 * Generates a sunlit seamless studio backdrop directly into an RGB buffer
 * (diagonal top-left to bottom-right gradient plus a soft top-left spotlight)
 * without relying on SVG/librsvg rendering.
 */
function buildBackdropRgb(size: number, palette: StudioPalette): Buffer {
  const buf = Buffer.allocUnsafe(size * size * 3);
  const denom = Math.max(1, 2 * (size - 1));
  const spotX = size * 0.2;
  const spotY = size * 0.15;
  const spotR = size * 0.78;
  const { light, hex, dark } = palette;

  for (let y = 0; y < size; y++) {
    const dy = y - spotY;
    const rowOff = y * size * 3;
    for (let x = 0; x < size; x++) {
      const t = (x + y) / denom;
      let r: number;
      let g: number;
      let b: number;
      if (t <= 0.5) {
        const u = t * 2;
        r = lerp(light[0], hex[0], u);
        g = lerp(light[1], hex[1], u);
        b = lerp(light[2], hex[2], u);
      } else {
        const u = (t - 0.5) * 2;
        r = lerp(hex[0], dark[0], u);
        g = lerp(hex[1], dark[1], u);
        b = lerp(hex[2], dark[2], u);
      }

      const dx = x - spotX;
      const dist = Math.min(1, Math.hypot(dx, dy) / spotR);
      // Soft top-left studio highlight fading to a subtle bottom-right falloff.
      const lift = (1 - dist) * 0.11;
      const shade = dist * 0.06;
      r = r * (1 - lift) + 255 * lift;
      g = g * (1 - lift) + 255 * lift;
      b = b * (1 - lift) + 255 * lift;
      r *= 1 - shade;
      g *= 1 - shade;
      b *= 1 - shade;

      const idx = rowOff + x * 3;
      buf[idx] = clampByte(r);
      buf[idx + 1] = clampByte(g);
      buf[idx + 2] = clampByte(b);
    }
  }
  return buf;
}

/**
 * Composites a transparent RGBA dish cutout onto a Saucy Fork studio backdrop.
 * Returns `null` when the input has no usable transparency (e.g. an opaque JPEG
 * from a fallback model or a cook's own photo), leaving the caller to use it as-is.
 */
export async function composeStudioDish(
  raw: Uint8Array,
  ground: PhotoGround,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const base = sharp(raw, { limitInputPixels: MAX_PIXELS }).autoOrient();
  const meta = await base.metadata();
  if (!meta.hasAlpha || !meta.width || !meta.height) return null;

  const alphaStats = await base.clone().extractChannel(3).stats();
  const alphaChannel = alphaStats.channels[0];
  // Completely opaque or completely empty: do not attempt cutout compositing.
  if (!alphaChannel || alphaChannel.min >= 250 || alphaChannel.max <= 5) {
    return null;
  }

  const size = Math.min(Math.max(meta.width, meta.height), MAX_CANVAS);
  const scaleFactor = size / 1024;
  const palette = STUDIO_PALETTES[ground];

  // Trim transparent margins so every bowl, plate, or skillet frames consistently.
  let trimmed: Buffer;
  try {
    trimmed = await base.clone().trim({ threshold: 10 }).png().toBuffer();
  } catch {
    trimmed = await base.clone().png().toBuffer();
  }
  const trimmedMeta = await sharp(trimmed).metadata();
  if (!trimmedMeta.width || !trimmedMeta.height) return null;

  const maxDishW = Math.round(size * 0.76);
  const maxDishH = Math.round(size * 0.72);
  const fitScale = Math.min(
    maxDishW / trimmedMeta.width,
    maxDishH / trimmedMeta.height,
  );
  const dishW = Math.max(1, Math.round(trimmedMeta.width * fitScale));
  const dishH = Math.max(1, Math.round(trimmedMeta.height * fitScale));

  const dishBuf = await sharp(trimmed)
    .resize(dishW, dishH, { kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();

  // Offset slightly upper-left to visually balance the right-down cast shadow.
  const dishLeft = clamp(
    Math.round((size - dishW) / 2 - size * 0.025),
    0,
    size - dishW,
  );
  const dishTop = clamp(
    Math.round((size - dishH) / 2 - size * 0.012),
    0,
    size - dishH,
  );

  const dishOnCanvas = await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: dishBuf, left: dishLeft, top: dishTop }])
    .png()
    .toBuffer();

  // Extract the un-squished alpha mask. Shifting strictly along a foreshortened
  // 45-degree sunlit ray (dx >> dy, ~2.8:1 right:down) tucks every left/top sunlit
  // edge behind the vessel while letting the shadow emerge cleanly below and right.
  const dishAlphaObj = await sharp(dishOnCanvas)
    .extractChannel(3)
    .toColourspace("b-w")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const dAlpha = dishAlphaObj.data;
  const dStride = dishAlphaObj.info.channels;

  // Quarter-res directional extrusion keeps the shadow silky-smooth and fast.
  const qSize = Math.max(32, Math.round(size / 4));
  const { data: qAlpha, info: qInfo } = await sharp(dAlpha, {
    raw: { width: size, height: size, channels: dStride },
  })
    .resize(qSize, qSize, { kernel: sharp.kernel.linear })
    .toColourspace("b-w")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const qStride = qInfo.channels;

  const extruded = Buffer.alloc(qSize * qSize);
  const maxDx = Math.max(1, Math.round((78 * scaleFactor) / 4));
  const maxDy = Math.max(1, Math.round((28 * scaleFactor) / 4));
  for (let step = 1; step <= EXTRUSION_STEPS; step++) {
    const t = step / EXTRUSION_STEPS;
    const dx = Math.round(maxDx * t);
    const dy = Math.round(maxDy * t);
    const weight = 1 - 0.34 * t;
    for (let y = dy; y < qSize; y++) {
      const sy = y - dy;
      const rowOff = y * qSize;
      const srcRowOff = sy * qSize;
      for (let x = dx; x < qSize; x++) {
        const val = (qAlpha[(srcRowOff + (x - dx)) * qStride] * weight) | 0;
        const idx = rowOff + x;
        if (val > extruded[idx]) extruded[idx] = val;
      }
    }
  }

  // Tight contact shadow anchoring the base without leaking past the left wall.
  const contactShifted = Buffer.alloc(size * size);
  const cDx = Math.max(1, Math.round(9 * scaleFactor));
  const cDy = Math.max(1, Math.round(4 * scaleFactor));
  for (let y = cDy; y < size; y++) {
    const sy = y - cDy;
    const rowOff = y * size;
    const srcRowOff = sy * size;
    for (let x = cDx; x < size; x++) {
      contactShifted[rowOff + x] = dAlpha[(srcRowOff + (x - cDx)) * dStride];
    }
  }

  const [castBlur, contactBlur] = await Promise.all([
    sharp(extruded, { raw: { width: qSize, height: qSize, channels: 1 } })
      .blur(Math.max(0.5, 2.4 * scaleFactor))
      .resize(size, size, { kernel: sharp.kernel.cubic })
      .toColourspace("b-w")
      .raw()
      .toBuffer({ resolveWithObject: true }),
    sharp(contactShifted, { raw: { width: size, height: size, channels: 1 } })
      .blur(Math.max(0.5, 4 * scaleFactor))
      .toColourspace("b-w")
      .raw()
      .toBuffer({ resolveWithObject: true }),
  ]);

  const shadowRgba = Buffer.allocUnsafe(size * size * 4);
  const cStride = castBlur.info.channels;
  const kStride = contactBlur.info.channels;
  const [sr, sg, sb] = palette.shadow;
  for (let p = 0; p < size * size; p++) {
    const castVal = castBlur.data[p * cStride] / 255;
    const contactVal = contactBlur.data[p * kStride] / 255;
    const aCast = castVal * palette.castOpacity;
    const aContact = contactVal * palette.contactOpacity;
    const combinedAlpha = 1 - (1 - aCast) * (1 - aContact);

    const i = p * 4;
    shadowRgba[i] = sr;
    shadowRgba[i + 1] = sg;
    shadowRgba[i + 2] = sb;
    shadowRgba[i + 3] = clampByte(combinedAlpha * 255);
  }

  const shadowPng = await sharp(shadowRgba, {
    raw: { width: size, height: size, channels: 4 },
  })
    .png()
    .toBuffer();

  const backdropRgb = buildBackdropRgb(size, palette);
  const composited = await sharp(backdropRgb, {
    raw: { width: size, height: size, channels: 3 },
  })
    .composite([
      { input: shadowPng, blend: "over" },
      { input: dishOnCanvas, blend: "over" },
    ])
    .png()
    .toBuffer();

  return new Uint8Array(composited);
}
