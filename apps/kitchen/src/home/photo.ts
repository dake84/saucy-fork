import { MAX_PHOTO_BYTES, type Photo } from "@saucy-fork/backend/planning";

const MAX_FILE_BYTES = 40 * 1024 * 1024;
// Enough to read a label, and small enough for a slow connection.
const LONGEST_EDGE = 1568;

export class PhotoError extends Error {}

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1]);
    reader.onerror = () => reject(new PhotoError("The photo is not readable."));
    reader.readAsDataURL(blob);
  });

/**
 * Scales a photo down and turns it into a JPEG. Drawing it anew also drops
 * what the phone wrote into the file, such as the place.
 */
export async function preparePhoto(file: File): Promise<Photo> {
  if (file.size > MAX_FILE_BYTES) {
    throw new PhotoError("This photo is too large. Take one under 40 MB.");
  }
  const image = await createImageBitmap(file).catch(() => {
    throw new PhotoError("This file is no photo I can read. Try a JPEG.");
  });
  const scale = Math.min(1, LONGEST_EDGE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  for (const quality of [0.82, 0.6, 0.4]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (blob && blob.size <= MAX_PHOTO_BYTES) {
      return { mimeType: "image/jpeg", data: await toBase64(blob) };
    }
  }
  throw new PhotoError("This photo is too large. Try another one.");
}
