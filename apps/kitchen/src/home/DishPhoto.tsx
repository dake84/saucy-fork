import { useState } from "react";
import type { Photo } from "./usePhotos";

/**
 * The photo of a dish. A generated one says so. Without a photo, or when the
 * file does not load, there is nothing, so the page never looks broken.
 */
export function DishPhoto({
  photo,
  alt,
  sizes,
  small = false,
  className = "",
}: {
  photo: Photo | undefined;
  /** What the picture shows, without saying that it is generated. */
  alt: string;
  /** How wide the picture is shown, for the choice among its sizes. */
  sizes: string;
  /** A thumbnail in a list. */
  small?: boolean;
  className?: string;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!photo || broken === photo.url) return null;
  return (
    <span
      className={`studio-white relative block overflow-hidden rounded-xl border-ink ${small ? "border-2" : "border-3"} ${className}`}
    >
      {/* `src` comes last, so that no browser loads it beside `srcSet`. */}
      <img
        alt={alt}
        loading={small ? "lazy" : "eager"}
        sizes={sizes}
        srcSet={photo.sources
          .map(({ url, width }) => `${url} ${width}w`)
          .join(", ")}
        src={photo.url}
        onError={() => setBroken(photo.url)}
        className="absolute inset-0 size-full object-cover"
      />
      {photo.isAi && (
        <span
          className={`absolute rounded-md bg-ink text-lg font-bold text-white ${small ? "bottom-1 left-1 px-1 leading-snug" : "bottom-2.5 left-2.5 px-2 py-0.5"}`}
        >
          AI image
        </span>
      )}
    </span>
  );
}
