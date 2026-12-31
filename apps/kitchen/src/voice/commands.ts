export type Command =
  "next" | "back" | "repeat" | "stop" | "yes" | "no" | "dismiss";

const phrases: Record<Command, string[]> = {
  next: [
    "weiter",
    "okay weiter",
    "und weiter",
    "weiter bitte",
    "nächster schritt",
    "der nächste schritt",
    "nenn mir den nächsten schritt",
    "fertig",
    "next",
    "next step",
  ],
  back: ["zurück", "schritt zurück", "einen schritt zurück", "back", "go back"],
  repeat: [
    "nochmal",
    "noch mal",
    "noch einmal",
    "nochmal bitte",
    "wiederhole das",
    "wie bitte",
    "repeat",
    "repeat that",
  ],
  stop: ["stopp", "stop", "sei still", "ruhe", "be quiet"],
  yes: [
    "ja",
    "ja bitte",
    "ja gerne",
    "ja genau",
    "ja passt",
    "ja mach das",
    "ja mach",
    "mach das",
    "passt",
    "yes",
    "yes please",
    "do it",
  ],
  no: [
    "nein",
    "nein danke",
    "nein lieber nicht",
    "nee",
    "ne",
    "lieber nicht",
    "doch nicht",
    "lass es",
    "no",
    "no thanks",
  ],
  dismiss: [
    "timer aus",
    "timer stopp",
    "timer stop",
    "wecker aus",
    "stopp",
    "stop",
    "aus",
    "okay",
    "ok",
    "danke",
    "ja",
    "timer off",
  ],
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
export function matchCommand(
  text: string,
  situation: { proposal: boolean; ringing: boolean },
): Command | null {
  const said = normalize(text);
  const commands: Command[] = ["next", "back", "repeat", "stop"];
  if (situation.ringing) commands.unshift("dismiss");
  // An open question comes first, so "ja" answers it and not the timer.
  if (situation.proposal) commands.unshift("yes", "no");
  return commands.find((name) => phrases[name].includes(said)) ?? null;
}

/** True for murmurs that should not interrupt the app while it talks. */
export function isFiller(text: string): boolean {
  return normalize(text)
    .split(" ")
    .every((word) => fillers.has(word));
}

/**
 * True when the microphone picked up what the app itself is saying. One or two
 * words may as well be the cook's answer, so a finished sentence needs three.
 */
export function isEcho(text: string, spoken: string, words = 3): boolean {
  const heard = normalize(text);
  return (
    heard.split(" ").length >= words &&
    ` ${normalize(spoken)} `.includes(` ${heard} `)
  );
}
