/**
 * The model behind every call to Claude. Name it nowhere else, so that a change
 * is one line. Haiku has no server side fallback when it declines a request.
 */
export const CLAUDE_MODEL = "claude-haiku-5-5";

/** What the cook gets instead of an answer Claude declines to give. */
export const REFUSAL_SENTENCE =
  "Dabei kann ich leider nicht helfen, aber frag mich gern etwas anderes.";

export class Refusal extends Error {}
