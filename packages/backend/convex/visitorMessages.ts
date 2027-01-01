/**
 * What the backend tells a visitor of the recipe site. The site knows these
 * sentences and says them in its own language, see `messageOf` there.
 */
export const VISITOR_MESSAGES = {
  signIn: "Please sign in first.",
  unpublished: "This recipe is no longer published.",
  tooFast: "That was a lot in a short time. Try again in {n} min.",
  stars: "A rating has 1 to 5 stars.",
  noComment: "Write a comment first.",
  commentLength: "A comment has at most {n} characters.",
  notYourComment: "You can only delete your own comments.",
  accountDeleted: "This account was deleted.",
  nameLength: "A name has 1 to {n} characters.",
  languageCode: "That is not a language code.",
  manyChanges: "That was a lot of changes. Try again later.",
  ownerAccount: "The owner's account cannot be deleted here.",
  noDeletion: "Deleting accounts is not set up yet.",
  deletionFailed: "The account could not be deleted. Try again.",
} as const;

export type VisitorMessage = keyof typeof VISITOR_MESSAGES;

/** The sentence with its number in place. */
export const visitorMessage = (key: VisitorMessage, n?: number): string =>
  VISITOR_MESSAGES[key].replace("{n}", String(n));

/** Which message a text is, and its number. Null for any other text. */
export function readVisitorMessage(
  text: string,
): { key: VisitorMessage; n: number } | null {
  for (const key of Object.keys(VISITOR_MESSAGES) as VisitorMessage[]) {
    const [before, after] = VISITOR_MESSAGES[key].split("{n}");
    if (after === undefined) {
      if (text === before) return { key, n: 0 };
    } else if (text.startsWith(before) && text.endsWith(after)) {
      const number = text.slice(before.length, -after.length);
      if (/^\d+$/.test(number)) return { key, n: Number(number) };
    }
  }
  return null;
}
