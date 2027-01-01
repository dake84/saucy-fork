/**
 * Which language the kitchen app speaks, and what it says without asking
 * Claude. Shared by the app and the backend.
 *
 * The owner and a German browser hear German, whatever the recipe. Everyone
 * else reads the English translation and hears the language of the recipe
 * shown: German only where there is no translation of a German one.
 */
import type { CookRecipe } from "./cooking";

export type Speech = "german" | "english";

export const isSpeech = (value: unknown): value is Speech =>
  value === "german" || value === "english";

const isGerman = (code: string) =>
  code.trim().toLowerCase().split("-")[0] === "de";

/** What who is looking wants to read and hear. */
export const viewerSpeech = (
  owner: boolean,
  browserLanguage: string,
): Speech => (owner || isGerman(browserLanguage) ? "german" : "english");

/** For a recipe on screen. An unknown language counts as the viewer's. */
export const speechOf = (
  recipeLanguage: string | undefined,
  viewer: Speech,
): Speech =>
  viewer === "german" || isGerman(recipeLanguage ?? "") ? "german" : "english";

/** A voice recorded in the language it speaks. */
const VOICES = {
  german: { voice: "aai-ilja", code: "de" },
  english: { voice: "aai-kyla", code: "en" },
} as const;

/** How AssemblyAI is asked to speak, on the socket and over HTTP. */
export const voiceSettings = (speech: Speech) => ({
  voice_id: VOICES[speech].voice,
  model_id: "assemblyai-tts-1-1",
  language: speech,
});

/** The code of a spoken language, as recipes are tagged with it. */
export const languageCode = (speech: Speech) => VOICES[speech].code;

/** The preference of the recognition. Other languages still get through. */
export const recognitionLanguages = (speech: Speech) =>
  JSON.stringify([languageCode(speech)]);

/** Sent to the backend. Without it, everything is as for German. */
export const languageExtra = (speech: Speech) =>
  speech === "english" ? { language: speech } : {};

export const LINES = {
  german: {
    changed: "Geändert.",
    unchanged: "Bleibt, wie es ist.",
    closing: "Fertig, guten Appetit. Was machst du beim nächsten Mal anders?",
    timer: (label: string) => `Der Timer ${label} ist fertig.`,
    yes: "Ja",
    no: "Nein",
    refusal:
      "Dabei kann ich leider nicht helfen, aber frag mich gern etwas anderes.",
    /** `mine` for the owner, whose dishes the matches are. */
    directions: (own: string[], fresh: string[], mine: boolean) =>
      [
        own.length > 0 &&
          `${mine ? "Von dir passt" : "Dazu passt"}: ${own.join(", ")}.`,
        fresh.length > 0 &&
          `${own.length > 0 ? "Oder neu" : "Meine Ideen"}: ${fresh.join(", ")}.`,
        "Worauf hast du Lust?",
      ]
        .filter(Boolean)
        .join(" "),
    suggestion: (title: string, minutes: number) =>
      `Mein Vorschlag: ${title}, etwa ${minutes} Minuten.`,
    suggestions: (count: number) =>
      `Hier sind ${count} Gerichte zum Vorkochen.`,
  },
  english: {
    changed: "Changed.",
    unchanged: "It stays as it is.",
    closing: "Done, enjoy your meal. What will you do differently next time?",
    timer: (label: string) => `The ${label} timer is done.`,
    yes: "Yes",
    no: "No",
    refusal: "I cannot help with that, but feel free to ask me something else.",
    directions: (own: string[], fresh: string[], mine: boolean) =>
      [
        own.length > 0 &&
          `${mine ? "From your dishes" : "These would fit"}: ${own.join(", ")}.`,
        fresh.length > 0 &&
          `${own.length > 0 ? "Or something new" : "My ideas"}: ${fresh.join(", ")}.`,
        "What are you in the mood for?",
      ]
        .filter(Boolean)
        .join(" "),
    suggestion: (title: string, minutes: number) =>
      `My suggestion: ${title}, about ${minutes} minutes.`,
    suggestions: (count: number) => `Here are ${count} dishes to cook ahead.`,
  },
};

// The voice reads "EL" or "tbsp" letter by letter.
const UNITS: Record<
  Speech,
  { pattern: RegExp; words: Record<string, string> }
> = {
  german: {
    pattern: /(?<![\p{L}\d])(EL|TL|g)(?!\p{L})/gu,
    words: { EL: "Esslöffel", TL: "Teelöffel", g: "Gramm" },
  },
  english: {
    pattern: /(?<![\p{L}\d])(tbsps?|tsps?|g)(?!\p{L})/gu,
    words: {
      tbsp: "tablespoons",
      tbsps: "tablespoons",
      tsp: "teaspoons",
      tsps: "teaspoons",
      g: "grams",
    },
  },
};

/** The amounts of what a step needs, with the units as words. */
export function amountsAloud(
  { ingredients, steps }: CookRecipe,
  step: number,
  speech: Speech,
): string {
  const { pattern, words } = UNITS[speech];
  const said = ingredients
    .filter(({ name }) => steps[step].uses.includes(name))
    .map(({ name, amount }) => `${amount} ${name}`)
    .join(", ")
    .replace(pattern, (unit) => words[unit]);
  // "1 tablespoon". The German words are the same for one and for many.
  return speech === "german"
    ? said
    : said.replace(/(?<=(?:^|, )1 (?:tablespoon|teaspoon|gram))s\b/g, "");
}
