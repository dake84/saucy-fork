/** Helpers for words in any language. */

/** Finds "Räucher" by "raucher" and "Weißkohl" by "weisskohl". */
export const simplify = (text: string) =>
  text
    .toLowerCase()
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");

const hints = {
  de: /(?<!\p{L})(und|mit|der|die|das|den|dem|ein|eine|nach|für|oder|nicht|dann|bis)(?!\p{L})/giu,
  en: /(?<!\p{L})(and|with|the|a|of|until|then|for|into|or|to)(?!\p{L})/giu,
};

/**
 * The `lang` of a recipe, so that compounds break well and screen readers
 * pronounce it. Recipes have no language field, so this counts common words.
 */
export function guessLanguage(text: string): "de" | "en" | "" {
  const de = text.match(hints.de)?.length ?? 0;
  const en = text.match(hints.en)?.length ?? 0;
  // A lone title may have no such word. Umlauts are a weaker hint.
  if (de === en) return /[äöüß]/i.test(text) ? "de" : "";
  return de > en ? "de" : "en";
}

/** The longest piece of a title that cannot break by itself. */
export const longestWord = (title: string) =>
  Math.max(...title.split(/[\s-]+/).map((word) => word.length));

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Splits a step at the ingredients it needs. A short ending makes no difference
 * ("Tomate" in "Tomaten"). A compound is also found by its last part ("Tofu"
 * for "Räuchertofu"), but not the other way round ("Öl" in "Chiliöl").
 */
export function markIngredients(
  text: string,
  needed: string[],
  /** All ingredients: "Milch" is not the coconut milk if there is milk, too. */
  all: string[],
): { text: string; needed: boolean }[] {
  if (needed.length === 0) return [{ text, needed: false }];
  const lowerText = text.toLowerCase();
  // Named in full, the last part is something else: soy sauce and "the sauce".
  const missing = needed
    .map((name) => name.toLowerCase())
    .filter((name) => !lowerText.includes(name));
  const taken = new Set(all.map((name) => name.toLowerCase()));
  const parts = (text.match(/\p{L}{4,}/gu) ?? []).filter((word) => {
    const part = word.toLowerCase();
    return !taken.has(part) && missing.some((name) => name.endsWith(part));
  });
  const names = [...new Set([...needed, ...parts])];
  const pattern = names
    .sort((a, b) => b.length - a.length)
    .map((name) => escaped(name) + (name.length > 3 ? "\\p{L}{0,2}" : ""))
    .join("|");
  return text
    .split(new RegExp(`(?<!\\p{L})(${pattern})(?!\\p{L})`, "giu"))
    .map((piece, index) => ({ text: piece, needed: index % 2 === 1 }))
    .filter((piece) => piece.text !== "");
}

export const count = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** Consonants that start a syllable together, the longest first. */
const onset =
  /(?:sch[lmnrw]?|str?|spr?|pf[lr]?|ch|ck|ph|qu|[bfgkp][lr]|[dt]r|kn|[^aeiouyäöü])$/iu;

/**
 * Offers places to break in words that no phone can show on one line, for
 * browsers without a hyphenation dictionary. Splits before the consonants that
 * start a syllable, which suits German compounds.
 */
export const breakable = (title: string) =>
  title.replace(/\p{L}{25,}/gu, (word) =>
    word.replace(
      /(?<=\p{L}{3}[aeiouyäöü])[^aeiouyäöü]+(?=[aeiouyäöü]\p{L}{2})/giu,
      (between) => between.replace(onset, "\u00ad$&"),
    ),
  );

const digit = "[\\d½¼¾⅓⅔⅛]";
const closedRange = new RegExp(`(?<=${digit})([-‐–—])(?=${digit})`, "g");
const spacedRange = new RegExp(`(?<=${digit}) ([-‐–—]) (?=${digit})`, "g");

/** Keeps "2–3" and "2 – 3" whole: a line may otherwise end at the dash. */
const unbrokenRanges = (text: string) =>
  text
    .replace(spacedRange, "\u00a0$1\u00a0")
    // Word joiners: no break before or after the dash.
    .replace(closedRange, "\u2060$1\u2060");

/** Keeps an amount and its unit on one line. */
export const unbroken = (text: string) =>
  unbrokenRanges(text).replaceAll(" ", "\u00a0");

/**
 * Keeps each number in an amount on the line of the word after it, mostly its
 * unit. The other spaces can break: "1 Kopf | (ca. | 1 kg)".
 */
export const unbrokenAmount = (amount: string) =>
  unbrokenRanges(amount).replace(/[\d½¼¾⅓⅔⅛][^ ]* /g, unbroken);

/** A timer's length: "45 min", "1 h 30 min", "24 h". */
export function duration(minutes: number) {
  if (minutes < 60) return unbroken(`${minutes} min`);
  const total = Math.round(minutes);
  const rest = total % 60;
  return unbroken(`${(total - rest) / 60} h${rest ? ` ${rest} min` : ""}`);
}
