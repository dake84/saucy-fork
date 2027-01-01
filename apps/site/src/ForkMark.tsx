import type { Version } from "./dishes";
import { Fork } from "./icons";
import { useText } from "./language";

/** The rank among all forks of a dish. Without a rating there is none. */
export function ForkMark({
  version,
  index,
}: {
  version: Version;
  /** The place among all forks, or null in a list that leaves some out. */
  index: number | null;
}) {
  const t = useText();
  return version.rating && index !== null && index < 3 ? (
    <span className="shrink-0 rounded-md bg-yolk px-1.5 py-0.5 text-base leading-tight font-extrabold">
      {t.top(index + 1)}
    </span>
  ) : (
    <span className="shrink-0 rounded-md bg-yolk p-1">
      <Fork className="size-4.5" />
    </span>
  );
}
