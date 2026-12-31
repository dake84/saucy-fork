import type { CSSProperties } from "react";
import type { Dish, Ground } from "./dishes";

const colors: Record<Ground, string> = {
  yolk: "bg-yolk text-ink",
  chilli: "bg-chilli text-white",
  ink: "bg-ink text-yolk",
  white: "bg-white text-ink",
};

/** The photo of a dish, or its first ingredients in large print. */
export function DishPhoto({
  image,
  ingredients,
  ground,
  alt = "",
  eager = false,
  moves,
  className = "",
}: {
  image: Dish["image"];
  ingredients: string[];
  ground: Ground;
  alt?: string;
  eager?: boolean;
  /** Takes part in the transition between the pages. */
  moves: boolean;
  className?: string;
}) {
  return (
    <div
      className={`photo relative overflow-hidden ${colors[ground]} ${className}`}
      style={moves ? { viewTransitionName: "dish-photo" } : undefined}
    >
      {image ? (
        <>
          <img
            src={image.url}
            alt={alt}
            loading={eager ? "eager" : "lazy"}
            className="absolute inset-0 size-full object-cover"
          />
          {image.isAi && (
            <span className="absolute bottom-2.5 left-2.5 rounded-md bg-ink px-2 py-0.5 text-base font-bold text-white">
              AI image
            </span>
          )}
        </>
      ) : (
        <div className="poster absolute inset-0 grid content-end p-4">
          <ul aria-hidden="true" className="font-extrabold uppercase">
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
