import { readVisitorMessage } from "@saucy-fork/backend/visitorMessages";
import { ConvexError } from "convex/values";
import type { Messages } from "./messages";

/**
 * What the backend said, in the site's language, or a sentence for everything
 * unexpected.
 */
export function messageOf(t: Messages, error: unknown): string {
  const known =
    error instanceof ConvexError && typeof error.data === "string"
      ? readVisitorMessage(error.data)
      : null;
  return known
    ? t.fromBackend(known.key).replace("{n}", t.number(known.n))
    : t.failed;
}
