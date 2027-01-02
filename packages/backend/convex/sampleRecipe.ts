import { sameRecipe, type CookRecipe } from "./cooking";
import { languageCode, type Speech } from "./speech";

/** Stands in until recipes can be saved from the chat. */
export const sampleRecipe: CookRecipe = {
  title: "Sichuan-Nudeln mit Räuchertofu und Weißkohl",
  servings: 2,
  ingredients: [
    { name: "Weizennudeln", amount: "200 g" },
    { name: "Räuchertofu", amount: "200 g" },
    { name: "Weißkohl", amount: "300 g" },
    { name: "Knoblauch", amount: "2 Zehen" },
    { name: "Sojasoße", amount: "2 EL" },
    { name: "Reisessig", amount: "1 EL" },
    { name: "Lao Gan Ma", amount: "1 EL" },
    { name: "Sichuanpfeffer", amount: "1 TL" },
    { name: "Öl", amount: "2 EL" },
  ],
  steps: [
    {
      text: "Weißkohl in feine Streifen schneiden, Tofu würfeln, Knoblauch hacken.",
      uses: ["Weißkohl", "Räuchertofu", "Knoblauch"],
    },
    {
      text: "Sojasoße, Reisessig und Lao Gan Ma zu einer Soße verrühren.",
      uses: ["Sojasoße", "Reisessig", "Lao Gan Ma"],
    },
    {
      text: "Nudeln nach Packung kochen, aber eine Minute kürzer. Eine Tasse Kochwasser aufheben.",
      uses: ["Weizennudeln"],
    },
    {
      text: "Öl im Wok stark erhitzen und den Tofu knusprig braten, etwa vier Minuten.",
      uses: ["Öl", "Räuchertofu"],
      timer: { label: "Tofu", minutes: 4 },
    },
    {
      text: "Sichuanpfeffer und Knoblauch kurz mitbraten, dann den Kohl dazugeben und drei Minuten pfannenrühren.",
      uses: ["Sichuanpfeffer", "Knoblauch", "Weißkohl"],
      timer: { label: "Kohl", minutes: 3 },
    },
    {
      text: "Nudeln, Soße und einen Schuss Kochwasser dazugeben und eine Minute durchschwenken.",
      uses: [],
      timer: { label: "Wok", minutes: 1 },
    },
  ],
};

/** The same dish, step by step, for who reads English. */
export const englishSampleRecipe: CookRecipe = {
  title: "Sichuan noodles with smoked tofu and white cabbage",
  servings: 2,
  ingredients: [
    { name: "wheat noodles", amount: "200 g" },
    { name: "smoked tofu", amount: "200 g" },
    { name: "white cabbage", amount: "300 g" },
    { name: "garlic", amount: "2 cloves" },
    { name: "soy sauce", amount: "2 tbsp" },
    { name: "rice vinegar", amount: "1 tbsp" },
    { name: "Lao Gan Ma", amount: "1 tbsp" },
    { name: "Sichuan pepper", amount: "1 tsp" },
    { name: "oil", amount: "2 tbsp" },
  ],
  steps: [
    {
      text: "Cut the white cabbage into fine strips, dice the tofu and chop the garlic.",
      uses: ["white cabbage", "smoked tofu", "garlic"],
    },
    {
      text: "Stir the soy sauce, rice vinegar and Lao Gan Ma into a sauce.",
      uses: ["soy sauce", "rice vinegar", "Lao Gan Ma"],
    },
    {
      text: "Cook the noodles as the packet says, but one minute less. Keep a cup of the cooking water.",
      uses: ["wheat noodles"],
    },
    {
      text: "Heat the oil in the wok until very hot and fry the tofu until crisp, about four minutes.",
      uses: ["oil", "smoked tofu"],
      timer: { label: "Tofu", minutes: 4 },
    },
    {
      text: "Fry the Sichuan pepper and garlic briefly, then add the cabbage and stir-fry for three minutes.",
      uses: ["Sichuan pepper", "garlic", "white cabbage"],
      timer: { label: "Cabbage", minutes: 3 },
    },
    {
      text: "Add the noodles, the sauce and a splash of cooking water and toss for one minute.",
      uses: [],
      timer: { label: "Wok", minutes: 1 },
    },
  ],
};

export const sampleFor = (speech: Speech): CookRecipe =>
  speech === "english" ? englishSampleRecipe : sampleRecipe;

/**
 * Whether a published dish with these titles and ingredients, in all its
 * languages, is the sample recipe.
 */
export const isSampleDish = (words: string[]) =>
  words.includes(sampleRecipe.title) ||
  words.includes(englishSampleRecipe.title);

/**
 * A cooking of the sample in the other language, in the one the cook reads:
 * the step, notes and timers stay. With changes of its own it stays as it is,
 * as they cannot be translated here, and so does any other recipe.
 */
export function inSampleLanguage<
  Cooking extends {
    recipeId: string | null;
    language?: string;
    original: CookRecipe;
    recipe: CookRecipe;
    proposal: unknown;
    timers: { label: string }[];
  },
>(cooking: Cooking, speech: Speech): Cooking {
  const wanted = sampleFor(speech);
  const other = sampleFor(speech === "english" ? "german" : "english");
  const { recipeId, original, recipe, timers } = cooking;
  if (
    recipeId !== null ||
    !sameRecipe(original, other) ||
    !sameRecipe(recipe, other)
  ) {
    return cooking;
  }
  /** What the timer of a step is called in the wanted language. */
  const renamed = (label: string) => {
    const step = other.steps.findIndex(({ timer }) => timer?.label === label);
    return wanted.steps[step]?.timer?.label ?? label;
  };
  return {
    ...cooking,
    language: languageCode(speech),
    original: wanted,
    recipe: wanted,
    // A change that was only offered is worded in the other language.
    proposal: null,
    timers: timers.map((timer) => ({ ...timer, label: renamed(timer.label) })),
  };
}
