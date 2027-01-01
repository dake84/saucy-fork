import type { Rating } from "./dishes";
import { Star } from "./icons";
import { useText } from "./language";

/** The average with its star. Nothing if nobody has rated yet. */
export function RatingSummary({
  rating,
  withCount = false,
}: {
  rating: Rating;
  withCount?: boolean;
}) {
  const t = useText();
  if (!rating) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 font-extrabold">
      <Star className="size-[0.95em]" />
      <span aria-hidden="true">{t.average(rating.average)}</span>
      {withCount && (
        <span aria-hidden="true" className="font-bold">
          ({t.number(rating.count)})
        </span>
      )}
      <span className="sr-only">{t.ratedBy(rating.average, rating.count)}</span>
    </span>
  );
}
