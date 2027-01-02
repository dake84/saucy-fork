import type { CSSProperties } from "react";
import type { Dish, Ground, PhotoGround } from "./dishes";
import { useText } from "./language";

const colors: Record<Ground, string> = {
  yolk: "bg-yolk text-ink",
  chilli: "bg-chilli text-white",
  ink: "bg-ink text-yolk",
  white: "bg-white text-ink",
};

const studioColors: Record<PhotoGround, string> = {
  yolk: "studio-yolk text-ink",
  chilli: "studio-chilli text-white",
  white: "studio-white text-ink",
};

/** The photo of a dish, or its first ingredients in large print. */
export function DishPhoto({
  image,
  ingredients,
  ground,
  photoGround,
  alt = "",
  lang,
  sizes,
  eager = false,
  priority = false,
  moves,
  className = "",
}: {
  image: Dish["image"];
  ingredients: string[];
  ground: Ground;
  /** Sunlit studio backdrop behind transparent AI cutouts. Never black. */
  photoGround?: PhotoGround;
  alt?: string;
  /** The language of the dish, for `alt` and the ingredients. */
  lang: string;
  /** How wide the picture is shown, for the choice among its sizes. */
  sizes: string;
  eager?: boolean;
  /** The first picture of the page, loaded before the others. */
  priority?: boolean;
  /** Takes part in the transition between the pages. */
  moves: boolean;
  className?: string;
}) {
  const t = useText();
  const surface = image
    ? studioColors[photoGround ?? (ground === "ink" ? "white" : ground)]
    : colors[ground];
  return (
    <div
      className={`photo relative overflow-hidden ${surface} ${className}`}
      style={moves ? { viewTransitionName: "dish-photo" } : undefined}
    >
      {image ? (
        <>
          {/* `src` comes last, so that no browser loads it beside `srcSet`. */}
          <img
            alt={alt}
            lang={lang}
            loading={eager || priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : undefined}
            sizes={sizes}
            srcSet={image.sources
              .map(({ url, width }) => `${url} ${width}w`)
              .join(", ")}
            src={image.url}
            className="absolute inset-0 size-full object-cover"
          />
          {image.isAi && (
            <span className="absolute bottom-2.5 left-2.5 rounded-md bg-ink px-2 py-0.5 text-base font-bold text-white">
              {t.aiImage}
            </span>
          )}
        </>
      ) : (
        <div className="poster absolute inset-0 grid content-end p-4">
          <ul
            aria-hidden="true"
            className="font-extrabold uppercase"
            lang={lang}
          >
            {ingredients.map((name) => (
              <li
                key={name}
                className="leading-[1.02] tracking-[-0.015em] whitespace-nowrap"
                style={
                  { "--length": name.toUpperCase().length } as CSSProperties
                }
              >
                {name}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
