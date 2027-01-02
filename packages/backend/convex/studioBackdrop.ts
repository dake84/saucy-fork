"use node";
/**
 * Turns transparent AI dish cutouts (or #00D4FF chroma-keyed Nano Banana
 * fallbacks) into normalized transparent PNGs with a soft, grounded tabletop
 * shadow in the alpha channel, so the web apps can render dynamic Saucy Fork
 * studio backdrops behind every tile in CSS.
 */
import sharp from "sharp";

/** Same pixel bound as `imageVariants.ts`. */
const MAX_PIXELS = 50_000_000;
const MAX_CANVAS = 1200;
const EXTRUSION_STEPS = 20;

/** Warm dark shadow RGB that stays rich on yolk, chilli, and off-white. */
const SHADOW_RGB = [42, 18, 4] as const;

/** Preset C: grounded diffuse tabletop shadow directly beneath the vessel base. */
const SHADOW = {
  baseScaleY: 0.62,
  maxDx: 16,
  maxDy: 22,
  falloff: 0.55,
  castBlur: 4.8,
  cDx: 1,
  cDy: 7,
  contactBlur: 6.0,
  castOpacity: 0.26,
  contactOpacity: 0.46,
  shiftX: 0.004,
  shiftY: 0.012,
};

const clampByte = (value: number) =>
  value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

const isCyanPixel = (r: number, g: number, b: number) =>
  Math.min(g, b) - r > 70 && b > 140 && g > 120 && r < 110;

/**
 * Extracts a transparent RGBA PNG from an opaque dish photo shot on a flat
 * `#00D4FF` cyan chroma-key background (used for the Nano Banana fallback).
 * Returns `null` if the four corners are not cyan, leaving the image untouched.
 */
export async function extractCyanCutout(
  raw: Uint8Array,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const { data, info } = await sharp(raw, { limitInputPixels: MAX_PIXELS })
    .autoOrient()
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height } = info;
  if (width < 32 || height < 32) return null;
  const rgba = new Uint8Array(data);

  const patch = Math.min(16, Math.floor(Math.min(width, height) / 4));
  const corners = [
    [0, 0],
    [width - patch, 0],
    [0, height - patch],
    [width - patch, height - patch],
  ];

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let total = 0;
  for (const [cx, cy] of corners) {
    let cR = 0;
    let cG = 0;
    let cB = 0;
    const n = patch * patch;
    for (let y = cy; y < cy + patch; y++) {
      for (let x = cx; x < cx + patch; x++) {
        const i = (y * width + x) * 4;
        cR += rgba[i];
        cG += rgba[i + 1];
        cB += rgba[i + 2];
      }
    }
    // Safety check: every corner must actually be bright cyan.
    if (!isCyanPixel(cR / n, cG / n, cB / n)) return null;
    sumR += cR;
    sumG += cG;
    sumB += cB;
    total += n;
  }

  const bgR = sumR / total;
  const bgG = sumG / total;
  const bgB = sumB / total;

  const bgDist = (idx: number) =>
    Math.hypot(rgba[idx] - bgR, rgba[idx + 1] - bgG, rgba[idx + 2] - bgB);
  const isBgLike = (idx: number, thresh: number) =>
    bgDist(idx) < thresh ||
    isCyanPixel(rgba[idx], rgba[idx + 1], rgba[idx + 2]);

  // Flood fill from all four edges so interior highlights are never touched.
  const pixels = width * height;
  const visited = new Uint8Array(pixels);
  const bgMask = new Uint8Array(pixels);
  const queue = new Int32Array(pixels);
  let head = 0;
  let tail = 0;

  const enqueue = (x: number, y: number) => {
    const p = y * width + x;
    if (visited[p]) return;
    visited[p] = 1;
    if (isBgLike(p * 4, 75)) {
      bgMask[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < width; x++) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) enqueue(x - 1, y);
    if (x + 1 < width) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y + 1 < height) enqueue(x, y + 1);
  }

  // Clear pure-cyan enclosed holes (e.g. a cast-iron skillet handle loop).
  for (let p = 0; p < pixels; p++) {
    if (!bgMask[p] && bgDist(p * 4) < 55) bgMask[p] = 1;
  }

  // Measure distance from background for edge feathering and cyan despill.
  const distToBg = new Uint8Array(pixels);
  distToBg.fill(255);
  const dQueue = new Int32Array(pixels);
  let dHead = 0;
  let dTail = 0;
  for (let p = 0; p < pixels; p++) {
    if (bgMask[p]) {
      distToBg[p] = 0;
      dQueue[dTail++] = p;
    }
  }
  while (dHead < dTail) {
    const p = dQueue[dHead++];
    const d = distToBg[p];
    if (d >= 8) continue;
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0 && distToBg[p - 1] > d + 1) {
      distToBg[p - 1] = d + 1;
      dQueue[dTail++] = p - 1;
    }
    if (x + 1 < width && distToBg[p + 1] > d + 1) {
      distToBg[p + 1] = d + 1;
      dQueue[dTail++] = p + 1;
    }
    if (y > 0 && distToBg[p - width] > d + 1) {
      distToBg[p - width] = d + 1;
      dQueue[dTail++] = p - width;
    }
    if (y + 1 < height && distToBg[p + width] > d + 1) {
      distToBg[p + width] = d + 1;
      dQueue[dTail++] = p + width;
    }
  }

  for (let p = 0; p < pixels; p++) {
    const i = p * 4;
    if (bgMask[p]) {
      rgba[i + 3] = 0;
      continue;
    }
    const d = distToBg[p];
    if (d <= 6) {
      const r = rgba[i];
      const g = rgba[i + 1];
      const b = rgba[i + 2];
      const cyanSpill = Math.max(0, Math.min(g, b) - r);
      if (d <= 2 && cyanSpill > 20) {
        rgba[i + 3] = Math.round(255 * Math.max(0, 1 - cyanSpill / 110));
      }
      if (cyanSpill > 6) {
        const neutral = Math.round(0.35 * r + 0.45 * g + 0.2 * b);
        const strength = Math.min(1, (7 - d) / 6) * Math.min(1, cyanSpill / 50);
        rgba[i] = Math.round(r * (1 - strength) + neutral * strength);
        rgba[i + 1] = Math.round(g * (1 - strength) + neutral * strength);
        rgba[i + 2] = Math.round(b * (1 - strength) + neutral * strength);
      }
    }
  }

  const alphaOnly = Buffer.allocUnsafe(pixels);
  for (let p = 0; p < pixels; p++) alphaOnly[p] = rgba[p * 4 + 3];
  const { data: smoothAlpha, info: sInfo } = await sharp(alphaOnly, {
    raw: { width, height, channels: 1 },
  })
    .blur(0.8)
    .toColourspace("b-w")
    .raw()
    .toBuffer({ resolveWithObject: true });

  const sStride = sInfo.channels;
  for (let p = 0; p < pixels; p++) {
    const a = smoothAlpha[p * sStride];
    rgba[p * 4 + 3] =
      a < 28 ? 0 : Math.min(255, Math.round(((a - 28) / 227) * 255));
  }

  const out = await sharp(rgba, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
  return new Uint8Array(out);
}

/**
 * Centers a transparent RGBA dish cutout and places a soft, grounded tabletop
 * shadow beneath its base in the alpha channel (transparent background, no
 * baked backdrop color). Returns `null` for opaque images so legacy photos and
 * cook uploads pass through unchanged.
 */
export async function renderStudioCutout(
  raw: Uint8Array,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const base = sharp(raw, { limitInputPixels: MAX_PIXELS }).autoOrient();
  const meta = await base.metadata();
  if (!meta.hasAlpha || !meta.width || !meta.height) return null;

  const alphaStats = await base.clone().extractChannel(3).stats();
  const alphaChannel = alphaStats.channels[0];
  if (!alphaChannel || alphaChannel.min >= 250 || alphaChannel.max <= 5) {
    return null;
  }

  const size = Math.min(Math.max(meta.width, meta.height), MAX_CANVAS);
  const scaleFactor = size / 1024;

  // Trim transparent margins so bowls, plates, and skillets frame uniformly.
  let trimmed: Buffer;
  try {
    trimmed = await base.clone().trim({ threshold: 10 }).png().toBuffer();
  } catch {
    trimmed = await base.clone().png().toBuffer();
  }
  const trimmedMeta = await sharp(trimmed).metadata();
  if (!trimmedMeta.width || !trimmedMeta.height) return null;

  // Sized to stay completely uncropped in phone/desktop 12rem tiles (~1.8:1),
  // 4:3 cards, 1:1 frames, and portrait wide tiles alike.
  const maxDishW = Math.round(size * 0.68);
  const maxDishH = Math.round(size * 0.56);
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

  const dishLeft = clamp(
    Math.round((size - dishW) / 2 - size * SHADOW.shiftX),
    0,
    size - dishW,
  );
  const dishTop = clamp(
    Math.round((size - dishH) / 2 - size * SHADOW.shiftY),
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

  // Ground-plane base mask = intersection of the dish silhouette and a
  // bottom-anchored compressed silhouette. Drops the elevated upper rim onto
  // the table plane (no floating wall shadow) without leaking past left edges.
  const compH = Math.max(1, Math.round(dishH * SHADOW.baseScaleY));
  const compTop = dishTop + (dishH - compH);
  const compBuf = await sharp(dishBuf)
    .resize(dishW, compH, { fit: "fill", kernel: sharp.kernel.linear })
    .png()
    .toBuffer();

  const [dishAlphaObj, compAlphaObj] = await Promise.all([
    sharp(dishOnCanvas)
      .extractChannel(3)
      .toColourspace("b-w")
      .raw()
      .toBuffer({ resolveWithObject: true }),
    sharp({
      create: {
        width: size,
        height: size,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([{ input: compBuf, left: dishLeft, top: compTop }])
      .extractChannel(3)
      .toColourspace("b-w")
      .raw()
      .toBuffer({ resolveWithObject: true }),
  ]);

  const dStride = dishAlphaObj.info.channels;
  const cStride0 = compAlphaObj.info.channels;
  const pixels = size * size;
  const baseAlpha = Buffer.allocUnsafe(pixels);
  for (let p = 0; p < pixels; p++) {
    const a = dishAlphaObj.data[p * dStride];
    const b = compAlphaObj.data[p * cStride0];
    baseAlpha[p] = a < b ? a : b;
  }

  // Quarter-res directional extrusion keeps the diffuse tabletop shadow fast.
  const qSize = Math.max(32, Math.round(size / 4));
  const { data: qAlpha, info: qInfo } = await sharp(baseAlpha, {
    raw: { width: size, height: size, channels: 1 },
  })
    .resize(qSize, qSize, { kernel: sharp.kernel.linear })
    .toColourspace("b-w")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const qStride = qInfo.channels;

  const extruded = Buffer.alloc(qSize * qSize);
  const maxDx = Math.round((SHADOW.maxDx * scaleFactor) / 4);
  const maxDy = Math.round((SHADOW.maxDy * scaleFactor) / 4);
  for (let step = 1; step <= EXTRUSION_STEPS; step++) {
    const t = step / EXTRUSION_STEPS;
    const dx = Math.round(maxDx * t);
    const dy = Math.round(maxDy * t);
    const weight = 1 - SHADOW.falloff * t;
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

  // Tight base contact shadow directly beneath the vessel foot.
  const contactShifted = Buffer.alloc(pixels);
  const cDx = Math.round(SHADOW.cDx * scaleFactor);
  const cDy = Math.round(SHADOW.cDy * scaleFactor);
  for (let y = cDy; y < size; y++) {
    const sy = y - cDy;
    const rowOff = y * size;
    const srcRowOff = sy * size;
    for (let x = cDx; x < size; x++) {
      contactShifted[rowOff + x] = baseAlpha[srcRowOff + (x - cDx)];
    }
  }

  const [castBlur, contactBlur] = await Promise.all([
    sharp(extruded, { raw: { width: qSize, height: qSize, channels: 1 } })
      .blur(Math.max(0.5, SHADOW.castBlur * scaleFactor))
      .resize(size, size, { kernel: sharp.kernel.cubic })
      .toColourspace("b-w")
      .raw()
      .toBuffer({ resolveWithObject: true }),
    sharp(contactShifted, { raw: { width: size, height: size, channels: 1 } })
      .blur(Math.max(0.5, SHADOW.contactBlur * scaleFactor))
      .toColourspace("b-w")
      .raw()
      .toBuffer({ resolveWithObject: true }),
  ]);

  const shadowRgba = Buffer.allocUnsafe(pixels * 4);
  const cbStride = castBlur.info.channels;
  const kbStride = contactBlur.info.channels;
  const [sr, sg, sb] = SHADOW_RGB;
  for (let p = 0; p < pixels; p++) {
    const castVal = castBlur.data[p * cbStride] / 255;
    const contactVal = contactBlur.data[p * kbStride] / 255;
    const aCast = castVal * SHADOW.castOpacity;
    const aContact = contactVal * SHADOW.contactOpacity;
    const combinedAlpha = 1 - (1 - aCast) * (1 - aContact);

    const i = p * 4;
    shadowRgba[i] = sr;
    shadowRgba[i + 1] = sg;
    shadowRgba[i + 2] = sb;
    shadowRgba[i + 3] = clampByte(combinedAlpha * 255);
  }

  const out = await sharp(shadowRgba, {
    raw: { width: size, height: size, channels: 4 },
  })
    .composite([{ input: dishOnCanvas, blend: "over" }])
    .png()
    .toBuffer();

  return new Uint8Array(out);
}
