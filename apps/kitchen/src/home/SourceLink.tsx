import { parseLink, siteName } from "@saucy-fork/backend/planning";

/** The page a recipe was inspired by. Nothing without a usable link. */
export function SourceLink({ url }: { url: string | undefined }) {
  const safe = parseLink(url);
  if (!safe) return null;
  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="flex min-h-12 items-center text-xl font-bold wrap-anywhere underline decoration-2 underline-offset-3"
    >
      Inspired by {siteName(safe)}
    </a>
  );
}
