import { isTexts, parseRecipe, type CookRecipe } from "./cooking";
import type { Speech } from "./speech";

/** Finding a dish before cooking. Shared by the start page and the backend. */

export type Diet = "meat" | "vegetarian";
export type Meals = "one" | "prep";

/** One of the cook's own dishes, as its last cooked version. */
export type Dish = {
  recipeId: string;
  title: string;
  servings: number;
  /** Estimated, null when nobody did. */
  minutes: number | null;
  /** Names only, in the order of the recipe. */
  ingredients: string[];
  cookedAt: number | null;
  /** What to do differently, from the last cooking that had notes. */
  notes: string[];
  /** Of the whole family of versions. */
  timesCooked: number;
  rating: { average: number; count: number } | null;
};

export type Match = { recipeId: string; have: string[]; missing: string[] };

/** A new recipe that is not saved yet. */
export type Suggestion = {
  minutes: number;
  recipe: CookRecipe;
  /** What the cook could ask for next. */
  ideas: string[];
  /** The page that inspired it, see `parseLink`. Shown with the recipe. */
  sourceUrl?: string;
};

export type TalkLine = { role: "user" | "assistant"; text: string };

/** `language` is what to write where nothing tells. German without it. */
export type Photo = { mimeType: string; data: string; language?: Speech };

/** What Claude read in the cook's own words, for the switches of the app. */
export type Reading = {
  /** Portions of a usual meal, null when the text does not tell. */
  portions: number | null;
  /** Weekdays, 0 is Sunday. */
  cookingDays: number[];
  /** Nobody here eats meat or fish. */
  vegetarian: boolean;
  /** Everything else that matters for a dish, to check it was understood. */
  points: string[];
};

/** How the cook describes their kitchen. Only they and the AI see it. */
export type Household = {
  /** Free text. It goes along with every question about a dish. */
  about: string;
  reading: Reading;
  showName: boolean;
};

/** Everything the cook has settled about the meal, next to their words. */
type Wanted = {
  items: string[];
  /** What the cook is going to buy for it. */
  buy: string[];
  /** The cook's own words so far, which may hold more than ingredients. */
  said: string;
  diet: Diet;
  /** Cooking ahead means the portions of a meal, for several days. */
  meals: Meals;
  portions: number;
  useUp: boolean;
  /** The cook's date, YYYY-MM-DD. */
  today: string;
  /** What to write where the words give no hint. German without it. */
  language?: Speech;
};

/** A dish in one line, before anyone writes the recipe. */
export type Direction = {
  title: string;
  note: string;
  minutes: number;
};

export type DirectionsRequest = Wanted & {
  /** What the cook just said or typed. */
  text: string | null;
  /** Titles on screen, so that "the second one" makes sense. */
  shown: string[];
  /** None of the ones on screen will do. */
  others: boolean;
};
export type Leftover = { name: string; from: string };
export type DirectionsAnswer = {
  items: string[];
  matches: Match[];
  directions: Direction[];
  /** The cook asked for one dish, so there is nothing left to choose. */
  decided: boolean;
  season: string[];
  leftovers: Leftover[];
  /** Portions that what is there would make. Null if nobody can tell. */
  enoughFor: number | null;
  wishes: string[];
};

export type SuggestRequest = Wanted & {
  direction: { title: string; note: string };
  /**
   * With one, the answer is an ImportAnswer made from it. A backend from
   * before ignores it and writes from `said`, so it is no route of its own.
   */
  source?: Source;
};

export type RefineRequest = {
  items: string[];
  diet: Diet;
  suggestion: Suggestion;
  /** What was asked for before, oldest first. */
  wishes: string[];
  wish: string;
  /** English: the answer to a wish without a hint, and the units. */
  language?: Speech;
};
/** Without a suggestion the recipe stays as it is. */
export type RefineAnswer = { answer: string; suggestion: Suggestion | null };

/** An idea, a pasted recipe or an old chat that a new recipe comes out of. */
export type Source = {
  text: string;
  /** The recipe chosen out of several in the text, or null at first. */
  pick: string | null;
};
export type RecipeChoice = { title: string; note: string };
/** A recipe page to take as inspiration. */
export type LinkRequest = { url: string; diet: Diet; language?: Speech };

/** Several recipes to choose from, or the one. Neither if there is none. */
export type ImportAnswer = {
  choices: RecipeChoice[];
  suggestion: Suggestion | null;
};

const LINK_LENGTH = 2000;
export const MAX_ITEMS = 40;
export const ITEM_LENGTH = 80;
/** What the field on the start page takes at once. */
export const TEXT_LENGTH = 1000;
/** A whole old chat. */
export const IMPORT_LENGTH = 100_000;
export const MAX_CHOICES = 8;
/**
 * What the cook's words may add up to. Far above one message, because what
 * does not fit is dropped from the start, where an allergy may stand.
 */
export const SAID_LENGTH = 10_000;
export const WISH_LENGTH = 2000;
export const MAX_WISHES = 20;
export const MAX_SUGGESTIONS = 3;
export const MAX_DIRECTIONS = 3;
export const MAX_SHOWN = 12;
export const MAX_IDEAS = 4;
export const IDEA_LENGTH = 40;
export const MAX_PORTIONS = 20;
export const ABOUT_LENGTH = 1000;
export const MAX_POINTS = 6;
export const POINT_LENGTH = 80;
export const MAX_LINES = 80;
export const LINE_LENGTH = 2000;
export const MAX_MATCHES = 3;
/** Bytes of a photo. The app sends a scaled-down one, well below this. */
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
/** Bytes of the cook's photo of a dish, which is kept. A phone photo fits. */
export const MAX_DISH_PHOTO_BYTES = 12 * 1024 * 1024;

/** How the base64 text of each accepted format starts. */
const signatures = new Map([
  ["image/jpeg", "/9j/"],
  ["image/png", "iVBORw0KGgo"],
  ["image/webp", "UklGR"],
]);

const fields = (value: unknown) => (value ?? {}) as Record<string, unknown>;

/** Only English changes anything, so nothing else is taken over. */
export const englishOf = (value: unknown): { language?: "english" } =>
  fields(value).language === "english" ? { language: "english" } : {};

const isDiet = (value: unknown): value is Diet =>
  value === "meat" || value === "vegetarian";

const isItems = (value: unknown): value is string[] =>
  isTexts(value, MAX_ITEMS, ITEM_LENGTH);

/** Trims a list from Claude or the cook: no blanks, no duplicates. */
export function cleanItems(items: string[]): string[] {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of items) {
    const text = item.replace(/\s+/g, " ").trim().slice(0, ITEM_LENGTH).trim();
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    clean.push(text);
  }
  return clean.slice(0, MAX_ITEMS);
}

export function parsePhoto(value: unknown): Photo | null {
  const { mimeType, data } = fields(value);
  if (typeof mimeType !== "string" || typeof data !== "string") return null;
  const signature = signatures.get(mimeType);
  if (!signature) return null;
  if (data.length > Math.ceil((MAX_PHOTO_BYTES * 4) / 3) + 4) return null;
  // The bytes have to be what the type claims.
  if (!data.startsWith(signature)) return null;
  if (data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data))
    return null;
  return { mimeType, data, ...englishOf(value) };
}

const isCount = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) &&
  (value as number) >= min &&
  (value as number) <= max;

/** Short texts from Claude or this device. What does not fit is left out. */
export const shortTexts = (value: unknown, max: number, length: number) =>
  Array.isArray(value)
    ? [
        ...new Set(
          value
            .filter((text) => typeof text === "string")
            .map((text) => text.replace(/\s+/g, " ").trim())
            .filter((text) => text !== "" && text.length <= length),
        ),
      ].slice(0, max)
    : [];

export function parseHousehold(
  value: unknown,
): Pick<Household, "about" | "showName"> | null {
  const { about, showName } = fields(value);
  if (typeof about !== "string" || about.length > ABOUT_LENGTH) return null;
  if (typeof showName !== "boolean") return null;
  return { about: about.trim(), showName };
}

export const nothingRead: Reading = {
  portions: null,
  cookingDays: [],
  vegetarian: false,
  points: [],
};

/** What Claude read. What makes no sense counts as not said. */
export function parseReading(value: unknown): Reading | null {
  const { portions, cookingDays, vegetarian, points } = fields(value);
  if (!Array.isArray(cookingDays) || !Array.isArray(points)) return null;
  const days = cookingDays.filter((day) => isCount(day, 0, 6));
  return {
    portions: isCount(portions, 1, MAX_PORTIONS) ? portions : null,
    cookingDays: [...new Set(days)].sort(),
    vegetarian: vegetarian === true,
    points: shortTexts(points, MAX_POINTS, POINT_LENGTH),
  };
}

function parseWanted(value: unknown): Wanted | null {
  const wanted = fields(value);
  const { items, buy, said, diet, meals, portions, useUp, today } = wanted;
  if (!isItems(items) || !isItems(buy) || !isDiet(diet)) return null;
  if (typeof said !== "string" || said.length > SAID_LENGTH) return null;
  if (meals !== "one" && meals !== "prep") return null;
  if (!isCount(portions, 1, MAX_PORTIONS)) return null;
  if (typeof useUp !== "boolean" || typeof today !== "string") return null;
  if (!/^\d{4}-\d\d-\d\d$/.test(today) || !Date.parse(today)) return null;
  return {
    ...{ items, buy, said, diet, meals, portions, useUp, today },
    ...englishOf(value),
  };
}

export function parseDirectionsRequest(
  value: unknown,
): DirectionsRequest | null {
  const { text, shown, others } = fields(value);
  const wanted = parseWanted(value);
  if (!wanted || !isTexts(shown, MAX_SHOWN, 200)) return null;
  if (text !== null && !isTexts([text], 1, SAID_LENGTH)) return null;
  if (text === null && !wanted.said && wanted.items.length === 0) return null;
  if (typeof others !== "boolean") return null;
  return { ...wanted, text: text as string | null, shown, others };
}

/** Added by others to a shared link. It would publish who shared it. */
const TRACKING =
  /^(utm_.*|fbclid|gclid|msclkid|igshid|igsh|si|mc_cid|mc_eid)$/i;
/** A link to a picture, which is never loaded. */
const PICTURE = /\.(avif|bmp|gif|heic|jpe?g|png|svg|tiff?|webp)$/i;

/**
 * The address of a public web page, without anchor and tracking, or null. No
 * other scheme, no sign-in, no bare host or IP address and no picture.
 */
export function parseLink(value: unknown): string | null {
  if (typeof value !== "string" || value.length > LINK_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  // A public name ends in letters, which no IP address does.
  if (!/\.([a-z]{2,}|xn--[a-z0-9-]+)\.?$/i.test(url.hostname)) return null;
  if (/\.(local|localhost|internal)\.?$/i.test(url.hostname)) return null;
  if (PICTURE.test(url.pathname)) return null;
  url.hash = "";
  for (const name of [...url.searchParams.keys()]) {
    if (TRACKING.test(name)) url.searchParams.delete(name);
  }
  return url.href.length <= LINK_LENGTH ? url.href : null;
}

/**
 * A post of TikTok or Instagram. A `short` link, as the share button makes
 * them, only names where the post is and is followed before the post is read.
 */
export type PostLink = { kind: "post" | "short"; url: string };

/** The link without what tells who shared it, or null for any other page. */
export function postLink(value: unknown): PostLink | null {
  const link = parseLink(value);
  if (!link) return null;
  const { hostname, pathname, port } = new URL(link);
  if (port) return null;
  const post = (url: string): PostLink => ({ kind: "post", url });
  const short = (url: string): PostLink => ({ kind: "short", url });
  if (/^(vm|vt)\.tiktok\.com$/.test(hostname)) {
    const code = /^\/([\w-]+)\/?$/.exec(pathname)?.[1];
    return code ? short(`https://${hostname}/${code}/`) : null;
  }
  if (/^((www|m)\.)?tiktok\.com$/.test(hostname)) {
    const code = /^\/t\/([\w-]+)\/?$/.exec(pathname)?.[1];
    if (code) return short(`https://www.tiktok.com/t/${code}/`);
    const video = /^\/(@[\w.-]*)\/(video|photo)\/(\d+)\/?$/.exec(pathname);
    return video
      ? post(`https://www.tiktok.com/${video[1]}/${video[2]}/${video[3]}`)
      : null;
  }
  if (/^((www|m)\.)?instagram\.com$/.test(hostname)) {
    const share = /^\/share\/((reel|p)\/)?[\w-]+\/?$/.exec(pathname);
    if (share) return short(`https://www.instagram.com${pathname}`);
    // With or without the name of the account in front.
    const found = /^(\/[\w.]+)?\/(reels?|p|tv)\/([\w-]+)\/?$/.exec(pathname);
    if (!found) return null;
    const type = found[2] === "reels" ? "reel" : found[2];
    return post(`https://www.instagram.com/${type}/${found[3]}/`);
  }
  return null;
}

/** What the share button puts around a link is shorter than this. */
const SHARED_WORDS = 200;

/** The one post the text links to, and how its link stands there. */
function findPost(text: string) {
  const links =
    text.match(/(https?:\/\/|\bwww\.|\b(vm|vt)\.tiktok\.com\/)\S+/gi) ?? [];
  const posts = links.flatMap((found) => {
    const written = found.replace(/[.,;:!?)\]"'»“”]+$/, "");
    const full = /^https?:/i.test(written) ? written : `https://${written}`;
    const post = postLink(full);
    return post ? [{ written, url: post.url }] : [];
  });
  if (new Set(posts.map(({ url }) => url)).size !== 1) return null;
  return { url: posts[0].url, written: posts.map((p) => p.written), links };
}

/**
 * The link to a post, if the text is essentially nothing but that: the link
 * alone, or with the few words that sharing adds. Null for any other text.
 */
export function sharedPostLink(text: unknown): string | null {
  if (typeof text !== "string" || text.length > LINK_LENGTH) return null;
  const post = findPost(text);
  if (!post) return null;
  const words = post.links.reduce((rest, link) => rest.replace(link, ""), text);
  return words.trim().length <= SHARED_WORDS ? post.url : null;
}

/**
 * What the screen does when the link `url`, read out of `text`, gave neither a
 * recipe nor a choice. Null for any other page than a post. A post asks for the
 * text instead, and what the cook wrote besides the link stays in the field.
 */
export function askForText(text: string, url: string, choices: number) {
  if (choices > 0 || !postLink(url)) return null;
  const written = findPost(text)?.written ?? [text.trim()];
  return {
    text: written.reduce((rest, link) => rest.replace(link, ""), text).trim(),
    notice:
      "There is no recipe in this post. Paste the text of the recipe yourself.",
  };
}

/** What a link is called on screen. */
export const siteName = (link: string) =>
  new URL(link).hostname.replace(/^www\./, "");

export function parseLinkRequest(value: unknown): LinkRequest | null {
  const { diet } = fields(value);
  const url = parseLink(fields(value).url);
  return isDiet(diet) && url ? { url, diet, ...englishOf(value) } : null;
}

export function parseSuggestRequest(value: unknown): SuggestRequest | null {
  const { direction, source } = fields(value);
  const wanted = parseWanted(value);
  if (!wanted) return null;
  const { title, note } = fields(direction);
  if (!isTexts([title], 1, 200)) return null;
  if (typeof note !== "string" || note.length > 200) return null;
  const request = { ...wanted, direction: { title: title as string, note } };
  if (source === undefined) return request;
  const parsed = parseSource(source);
  return parsed && { ...request, source: parsed };
}

function parseSource(value: unknown): Source | null {
  const { text, pick } = fields(value);
  if (!isTexts([text], 1, IMPORT_LENGTH) || !(text as string).trim()) {
    return null;
  }
  if (pick !== null && !isTexts([pick], 1, 200)) return null;
  return { text: text as string, pick: pick as string | null };
}

const isTalkLine = (value: unknown) => {
  const { role, text } = fields(value);
  return (
    (role === "user" || role === "assistant") && isTexts([text], 1, LINE_LENGTH)
  );
};

export function parseTalk(value: unknown): TalkLine[] | null {
  if (!Array.isArray(value) || value.length > MAX_LINES) return null;
  if (!value.every(isTalkLine)) return null;
  return (value as TalkLine[]).map(({ role, text }) => ({ role, text }));
}

export function parseSuggestion(value: unknown): Suggestion | null {
  const { minutes, recipe, ideas } = fields(value);
  if (!Number.isInteger(minutes)) return null;
  if ((minutes as number) < 1 || (minutes as number) > 24 * 60) return null;
  const parsed = parseRecipe(recipe);
  if (!parsed) return null;
  const sourceUrl = parseLink(fields(value).sourceUrl);
  return {
    ...(sourceUrl && { sourceUrl }),
    minutes: minutes as number,
    recipe: parsed,
    ideas: shortTexts(ideas, MAX_IDEAS, IDEA_LENGTH),
  };
}

export function parseRefineRequest(value: unknown): RefineRequest | null {
  const { items, diet, suggestion, wishes, wish } = fields(value);
  if (!isItems(items) || !isDiet(diet)) return null;
  if (!isTexts(wishes, MAX_WISHES, WISH_LENGTH)) return null;
  if (!isTexts([wish], 1, WISH_LENGTH)) return null;
  const parsed = parseSuggestion(suggestion);
  if (!parsed) return null;
  return {
    ...{ items, diet, suggestion: parsed, wishes, wish: wish as string },
    ...englishOf(value),
  };
}
