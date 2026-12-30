export type Command = "next" | "back" | "repeat" | "stop";

const phrases: Record<Command, string[]> = {
  next: ["weiter", "nächster schritt", "nenn mir den nächsten schritt", "next"],
  back: ["zurück", "schritt zurück", "back"],
  repeat: ["nochmal", "wiederhole das", "wie bitte", "repeat"],
  stop: ["stopp", "stop", "sei still", "ruhe"],
};

const fillers = new Set(
  "mhm mm hm hmm äh ähm ah oh ok okay ja genau gut alles klar aha".split(" "),
);

export const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

/** Commands the app handles itself, without waiting for Claude. */
export function matchCommand(text: string): Command | null {
  const said = normalize(text);
  const hit = Object.entries(phrases).find(([, list]) => list.includes(said));
  return hit ? (hit[0] as Command) : null;
}

/** True for murmurs that should not interrupt the app while it talks. */
export function isFiller(text: string): boolean {
  return normalize(text)
    .split(" ")
    .every((word) => fillers.has(word));
}
