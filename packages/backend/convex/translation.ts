/**
 * Checks and assembles the translations of a recipe. Nothing here calls the AI
 * or the database.
 */
import { parseRecipe, sameStep, type CookRecipe, type Step } from "./cooking";

/** The languages every published recipe has. */
export const TARGETS = ["de", "en"] as const;
export type Target = (typeof TARGETS)[number];

/** A recipe's text. The servings are the same in every language. */
export type Text = Pick<CookRecipe, "title" | "ingredients" | "steps">;

export const primaryLanguage = (code: string) =>
  code.trim().toLowerCase().split("-")[0];

export const textOf = ({ title, ingredients, steps }: Text): Text => ({
  title,
  ingredients,
  steps,
});

const FRACTIONS: Record<string, string> = {
  "¼": "1/4",
  "½": "1/2",
  "¾": "3/4",
  "⅓": "1/3",
  "⅔": "2/3",
  "⅛": "1/8",
};

/** One spelling for a number: "1,5" is "1.5", "1.000" and "1,000" are "1000". */
const plain = (text: string) =>
  text
    .replace(/[¼½¾⅓⅔⅛]/g, (sign) => ` ${FRACTIONS[sign]}`)
    .replace(/(?<=[1-9]\d{0,2})[.,](?=\d{3}(?!\d))/g, "")
    .replace(/(?<=\d),(?=\d)/g, ".");

const numbers = (text: string) => plain(text).match(/\d+(?:\.\d+)?/g) ?? [];

const END = "(?![\\p{L}])";
const unit = (pattern: string, flags = "giu") =>
  new RegExp(`(\\d+(?:\\.\\d+)?)[\\s-]*(?:${pattern})${END}`, flags);

/** Units that are the same in German and English. */
const METRIC = {
  g: unit("g|gr|gramm|grams?"),
  kg: unit("kg|kilos?|kilogramm|kilograms?"),
  ml: unit("ml|milliliter|millilitres?|milliliters?"),
  l: unit("l|liter|litres?|liters?"),
  cm: unit("cm|zentimeter|centimetres?|centimeters?"),
  celsius: unit(
    "°\\s*C|grad(?:\\s*celsius)?|degrees?(?:\\s*(?:celsius|C))?|°(?!\\s*F)",
  ),
  fahrenheit: unit("°\\s*F|degrees?\\s*fahrenheit"),
};

// "EL" and "TL" start with a capital. Many write "El" and "Tl".
const SPOONS = {
  tablespoon: [
    unit("E[Ll]", "gu"),
    unit("esslöffeln?|essl|tbsps?|tablespoons?"),
  ],
  teaspoon: [unit("T[Ll]", "gu"), unit("teelöffeln?|teel|tsps?|teaspoons?")],
};

/** The spoon words that do not belong into a language. */
const FOREIGN_SPOONS: Record<Target, RegExp[]> = {
  de: [unit("tbsps?|tablespoons?|tsps?|teaspoons?")],
  en: [unit("E[Ll]|T[Ll]", "gu"), unit("esslöffeln?|teelöffeln?")],
};

const found = (text: string, pattern: RegExp) =>
  [...plain(text).matchAll(pattern)].map((match) => match[1]);

const sorted = (values: string[]) => [...values].sort().join(" ");

/**
 * Whether the numbers and units of a text are the same in its translation.
 * Spoons are only counted for a German or English source: the spoon words of
 * other languages are not known here.
 */
function sameQuantities(
  source: string,
  translated: string,
  from: string,
  to: Target,
): boolean {
  if (sorted(numbers(source)) !== sorted(numbers(translated))) return false;
  const metric = Object.values(METRIC).every(
    (pattern) =>
      sorted(found(source, pattern)) === sorted(found(translated, pattern)),
  );
  if (!metric) return false;
  if (FOREIGN_SPOONS[to].some((pattern) => found(translated, pattern).length)) {
    return false;
  }
  if (!(TARGETS as readonly string[]).includes(from)) return true;
  return Object.values(SPOONS).every((patterns) => {
    const count = (text: string) =>
      sorted(patterns.flatMap((pattern) => found(text, pattern)));
    return count(source) === count(translated);
  });
}

/**
 * A translation that fits its source, or null. It has the same ingredients,
 * steps and timers in the same order, the same numbers, and every step uses the
 * translation of what the source step uses.
 */
export function checkTranslation(
  source: Text,
  value: unknown,
  from: string,
  to: Target,
): Text | null {
  const parsed = parseRecipe({ ...(value as object), servings: 1 });
  if (!parsed) return null;
  const { title, ingredients, steps } = parsed;
  if (ingredients.length !== source.ingredients.length) return null;
  if (steps.length !== source.steps.length) return null;
  const same = (a: string, b: string) => sameQuantities(a, b, from, to);
  if (!same(source.title, title)) return null;
  const fits = source.ingredients.every(({ name, amount }, index) => {
    const other = ingredients[index];
    return (
      same(name, other.name) &&
      same(amount, other.amount) &&
      (amount === "") === (other.amount === "")
    );
  });
  if (!fits) return null;

  const names = new Map(
    source.ingredients.map(({ name }, index) => [
      name,
      ingredients[index].name,
    ]),
  );
  const checked: Step[] = [];
  for (const [index, step] of source.steps.entries()) {
    const other = steps[index];
    const uses = step.uses.map((name) => names.get(name)!);
    if (sorted(uses) !== sorted(other.uses)) return null;
    if (!same(step.text, other.text)) return null;
    if (!step.timer !== !other.timer) return null;
    if (step.timer && other.timer) {
      if (step.timer.minutes !== other.timer.minutes) return null;
      if (!same(step.timer.label, other.timer.label)) return null;
    }
    // In the order of the source, so that versions compare as they are.
    checked.push({ ...other, uses });
  }
  return { title, ingredients, steps: checked };
}

/** What a version takes over from the translation of its original. */
export type Known = {
  title: string | null;
  ingredients: { name: string | null; amount: string | null }[];
  steps: (Step | null)[];
};

/**
 * `original` is the text of the original dish and `translated` its translation,
 * both with the same ingredients and steps. Ingredients are matched by name,
 * steps by all they say.
 */
export function knownParts(
  version: Text,
  original: Text,
  translated: Text,
): Known {
  return {
    title: version.title === original.title ? translated.title : null,
    ingredients: version.ingredients.map(({ name, amount }) => {
      const at = original.ingredients.findIndex((item) => item.name === name);
      if (at < 0) return { name: null, amount: null };
      const other = translated.ingredients[at];
      return {
        name: other.name,
        amount:
          original.ingredients[at].amount === amount ? other.amount : null,
      };
    }),
    steps: version.steps.map((step) => {
      const at = original.steps.findIndex((item) => sameStep(item, step));
      return at < 0 ? null : translated.steps[at];
    }),
  };
}

export const isComplete = ({ title, ingredients, steps }: Known) =>
  title !== null &&
  ingredients.every(({ name, amount }) => name !== null && amount !== null) &&
  steps.every((step) => step !== null);

/**
 * Puts the known parts over a translation of the whole version, which may be
 * missing if all is known. The steps name the ingredients as they end up.
 */
export function withKnown(
  version: Text,
  translated: Text | null,
  known: Known,
): Text {
  const ingredients = version.ingredients.map((_, index) => ({
    name: known.ingredients[index].name ?? translated!.ingredients[index].name,
    amount:
      known.ingredients[index].amount ?? translated!.ingredients[index].amount,
  }));
  const names = new Map(
    version.ingredients.map(({ name }, index) => [
      name,
      ingredients[index].name,
    ]),
  );
  const steps = version.steps.map((step, index) => ({
    ...(known.steps[index] ?? translated!.steps[index]),
    uses: step.uses.map((name) => names.get(name)!),
  }));
  return { title: known.title ?? translated!.title, ingredients, steps };
}
