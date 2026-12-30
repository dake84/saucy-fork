import { ConvexError } from "convex/values";

/** The backend's own words, or a sentence for everything unexpected. */
export const messageOf = (error: unknown) =>
  error instanceof ConvexError && typeof error.data === "string"
    ? error.data
    : "That did not work. Check your connection and try again.";
