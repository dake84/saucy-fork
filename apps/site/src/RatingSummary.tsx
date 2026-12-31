import type { Rating } from "./dishes";
import { Star } from "./icons";
import { count } from "./text";

/** The average with its star. Nothing if nobody has rated yet. */
export function RatingSummary({
  rating,
  withCount = false,
}: {
  rating: Rating;
  withCount?: boolean;
}) {
  if (!rating) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 font-extrabold">
      <Star className="size-[0.95em]" />
      <span className="sr-only">Rated</span>
      {rating.average.toFixed(1)}
      <span className={withCount ? "font-bold" : "sr-only"}>
        <span className="sr-only">of 5 by </span>
        <span aria-hidden="true">({rating.count})</span>
        <span className="sr-only">{count(rating.count, "visitor")}</span>
      </span>
    </span>
  );
}
