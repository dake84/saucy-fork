/**
 * Every published recipe is there in German and English. After a recipe is
 * saved, Claude finds out its language and adds what is missing, in the
 * background. The cook's own text stays as it is.
 *
 * Only the recipe and its tags are sent, never notes, talks or the household.
 * `kitchenLimiter` bounds the calls of a day. What it holds back stays
 * untranslated until `backfill` runs.
 */
import { v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  env,
  internalAction,
  internalMutation,
  internalQuery,
  type ActionCtx,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { parseRecipe, sameRecipe } from "./cooking";
import { kitchenLimiter } from "./kitchenLimits";
import { Refusal } from "./model";
import { reportError } from "./monitoring";
import { ask, list, object, orNull, tagged, text } from "./plan";
import { findTagName } from "./site";
import { recipeFields, recipeTranslationValidator } from "./schema";
import {
  checkTranslation,
  isComplete,
  knownParts,
  primaryLanguage,
  TARGETS,
  textOf,
  withKnown,
  type Known,
  type Target,
  type Text,
} from "./translation";

/** Raise it when the translations get better, for `backfill` to redo them. */
const REVISION = 1;
const MAX_ATTEMPTS = 3;
const RETRY_AFTER_MS = [60_000, 10 * 60_000];
const MAX_TAGS = 20;
const MAX_TAG_LENGTH = 40;
/** The most recipes `backfill` looks at and translates in one run. */
const MAX_RECIPES = 500;
const MAX_PER_RUN = 20;
const DEFAULT_PER_RUN = 10;
/** Starts no recipe later, so that a run ends within 10 minutes. */
const LAST_START_MS = 5 * 60_000;

/** No more calls today. The recipe waits for `backfill`. */
class Limited extends Error {}

/** Call after the text of a recipe was stored. Without a key nothing happens. */
export async function requestTranslation(
  ctx: MutationCtx,
  recipeId: Id<"recipes">,
) {
  if (!env.ANTHROPIC_API_KEY) return;
  await ctx.scheduler.runAfter(0, internal.translate.recipe, {
    recipeId,
    attempt: 1,
  });
}

/** What to add to a patch that changes the text: the old translations go. */
export const untranslated = {
  language: undefined,
  translations: undefined,
  translationRevision: undefined,
  translationFailedAt: undefined,
};

const tagsOf = ({ tags }: Doc<"recipes">) =>
  tags.filter((tag) => tag.length <= MAX_TAG_LENGTH).slice(0, MAX_TAGS);

/** The stored translation into a language, whatever the case of its code. */
const translationOf = (
  translations: Doc<"recipes">["translations"],
  target: Target,
) =>
  Object.entries(translations ?? {}).find(
    ([code]) => code.toLowerCase() === target,
  )?.[1];

/** `translationRevision` of a version whose original got new words. */
const STALE = 0;
/** Later, so that a version translated along with its original is done. */
const REALIGN_AFTER_MS = 60_000;
const MAX_VERSIONS = 100;

async function requestRealign(ctx: MutationCtx, recipeId: Id<"recipes">) {
  if (!env.ANTHROPIC_API_KEY) return;
  await ctx.scheduler.runAfter(REALIGN_AFTER_MS, internal.translate.recipe, {
    recipeId,
    attempt: 1,
  });
}

/**
 * Call after an original got new translations: its versions take over the new
 * words. They keep their old translations until then.
 */
export async function realignVersions(
  ctx: MutationCtx,
  originalId: Id<"recipes">,
) {
  const versions = await ctx.db
    .query("recipes")
    .withIndex("by_visibility_and_parent", (q) =>
      q.eq("visibility", "public").eq("parentId", originalId),
    )
    .take(MAX_VERSIONS);
  for (const { _id, translations } of versions) {
    // One without translations is still to be translated anyway.
    if (!translations) continue;
    await ctx.db.patch("recipes", _id, { translationRevision: STALE });
    await requestRealign(ctx, _id);
  }
}

/** Whether a language or a tag name is not there. */
async function isMissing(
  ctx: QueryCtx,
  recipe: Doc<"recipes">,
  /** Tags that are known to have a name, so that each is looked up once. */
  named = new Set<string>(),
) {
  if (!recipe.language) return true;
  const own = primaryLanguage(recipe.language);
  if (
    TARGETS.some((to) => to !== own && !translationOf(recipe.translations, to))
  ) {
    return true;
  }
  for (const tag of tagsOf(recipe)) {
    if (named.has(tag)) continue;
    if (!(await findTagName(ctx, tag))) return true;
    named.add(tag);
  }
  return false;
}

const jobValidator = v.object({
  source: v.object(recipeFields),
  tags: v.array(v.string()),
  parentId: v.union(v.id("recipes"), v.null()),
  /** For a version: its original and what that is called in other languages. */
  original: v.union(
    v.object({
      text: v.object(recipeTranslationValidator.fields),
      language: v.union(v.string(), v.null()),
      translations: v.record(v.string(), recipeTranslationValidator),
    }),
    v.null(),
  ),
});
type Job = Infer<typeof jobValidator>;

/**
 * What translating a recipe needs. Null if there is nothing to do: it is gone
 * or private, nothing is missing, or the kitchen app could not open it.
 * `force` asks even for what is there, unless this revision wrote it. A version
 * whose original got new words is always asked for.
 */
export const job = internalQuery({
  args: { recipeId: v.id("recipes"), force: v.boolean() },
  returns: v.union(jobValidator, v.null()),
  handler: async (ctx, { recipeId, force }) => {
    const recipe = await ctx.db.get("recipes", recipeId);
    if (recipe?.visibility !== "public") return null;
    const redo =
      recipe.translationRevision === STALE ||
      (force && recipe.translationRevision !== REVISION);
    if (!redo && !(await isMissing(ctx, recipe))) return null;
    const source = parseRecipe(recipe);
    if (!source) return null;

    const parent = recipe.parentId
      ? await ctx.db.get("recipes", recipe.parentId)
      : null;
    const original = parent?.visibility === "public" && parseRecipe(parent);
    return {
      source,
      tags: tagsOf(recipe),
      parentId: original ? parent._id : null,
      original: original
        ? {
            text: textOf(original),
            language: parent.language ? primaryLanguage(parent.language) : null,
            translations: parent.translations ?? {},
          }
        : null,
    };
  },
});

/**
 * Stores checked translations, unless the text changed meanwhile. Without
 * `force` what is there already stays, except in a version that waits for the
 * words of its original. A version whose original got new words while Claude
 * was asked about it is stored and then translated again.
 */
export const save = internalMutation({
  args: {
    recipeId: v.id("recipes"),
    source: v.object(recipeFields),
    language: v.string(),
    translations: v.record(v.string(), recipeTranslationValidator),
    tags: v.array(v.object({ tag: v.string(), de: v.string() })),
    force: v.boolean(),
    /** What the original of a version was called when it was asked. */
    originalTranslations: v.optional(
      v.record(v.string(), recipeTranslationValidator),
    ),
  },
  returns: v.null(),
  handler: async (ctx, { recipeId, source, force, ...result }) => {
    const recipe = await ctx.db.get("recipes", recipeId);
    const now = recipe && parseRecipe(recipe);
    if (!recipe || !now || !sameRecipe(now, source)) return null;

    const replace = force || recipe.translationRevision === STALE;
    const translations = { ...recipe.translations };
    let written = false;
    let kept = false;
    for (const [to, translated] of Object.entries(result.translations)) {
      const codes = Object.keys(translations).filter(
        (code) => code.toLowerCase() === to,
      );
      if (codes.length > 0 && !replace) {
        kept = true;
        continue;
      }
      written = true;
      for (const code of codes) delete translations[code];
      translations[to] = translated;
    }
    const original =
      written && recipe.parentId
        ? await ctx.db.get("recipes", recipe.parentId)
        : null;
    const asked = result.originalTranslations;
    const outdated =
      !!original &&
      !!asked &&
      TARGETS.some(
        (to) =>
          JSON.stringify(translationOf(original.translations, to)) !==
          JSON.stringify(translationOf(asked, to)),
      );
    await ctx.db.patch("recipes", recipeId, {
      language: result.language,
      translations,
      // A translation that stays was not redone, so `backfill` still may.
      translationRevision: outdated
        ? STALE
        : kept
          ? recipe.translationRevision
          : REVISION,
      translationFailedAt: undefined,
    });
    for (const { tag, de } of result.tags) {
      const known = await findTagName(ctx, tag);
      if (!known) await ctx.db.insert("tagNames", { tag, de });
      else if (force) await ctx.db.patch("tagNames", known._id, { de });
    }
    if (outdated) await requestRealign(ctx, recipeId);
    if (written && !recipe.parentId) await realignVersions(ctx, recipeId);
    return null;
  },
});

export const failed = internalMutation({
  args: { recipeId: v.id("recipes") },
  returns: v.null(),
  handler: async (ctx, { recipeId }) => {
    if (await ctx.db.get("recipes", recipeId)) {
      await ctx.db.patch("recipes", recipeId, {
        translationFailedAt: Date.now(),
      });
    }
    return null;
  },
});

const translationSchema = object({
  title: text("At most 150 characters."),
  ingredients: list(
    object({
      name: text("Unique in this list, at most 90 characters."),
      amount: text("At most 60 characters. Empty if the original is."),
    }),
  ),
  steps: list(
    object({
      text: text("The step."),
      uses: list(text("A translated ingredient name, exactly as listed.")),
      timer: orNull(
        object({
          label: text("At most 40 characters."),
          minutes: { type: "number" },
        }),
      ),
    }),
  ),
});

const RULES = `You translate a recipe of a cookbook.
"language": the language the text of <recipe> is written in, as a two-letter code such as "de", "en" or "fr".
"de": the recipe in German, or null if it is written in German. "en": the recipe in English, or null if it is written in English.
- It reads as if somebody had written it in that language: the usual kitchen words, not word for word.
- One ingredient has one name throughout the recipe: in the list, in "uses" and in the step texts.
- Proper names of dishes and products stay as they are, such as "Shakshuka" or "Lao Gan Ma".
- The same ingredients, steps and timers, as many and in the same order. Never add, drop or merge one.
- "uses" of a step lists the translated names of exactly the ingredients the original step uses.
- A step has a timer only where the original has one, with the same "minutes".
- All numbers, grams, millilitres and °C stay as they are: never convert, round or add one. Write digits where the original has digits and words where it has words.
- Spoons are carried over: EL is tbsp, TL is tsp.
- <already_translated> holds what this cookbook already calls parts of this recipe. Use those names and words for them everywhere.
"tags": the German name of every tag in <tags>, in the same order, one or two words.`;

type Answer = {
  language: string;
  translations: Record<string, Text>;
  tags: { tag: string; de: string }[];
};

/**
 * What the original already says about this version, per target language. Only
 * from a translation that passes the checks itself.
 */
function knownOf({ source, original }: Job) {
  const known: Partial<Record<Target, Known>> = {};
  if (!original?.language) return known;
  const { text, language, translations } = original;
  for (const to of TARGETS) {
    const translated = translationOf(translations, to);
    const checked =
      translated && checkTranslation(text, translated, language, to);
    if (checked) known[to] = knownParts(source, text, checked);
  }
  return known;
}

/** The known parts over `translated`, if the result passes the checks. */
function merged(
  source: Text,
  translated: Text | null,
  known: Known,
  from: string,
  to: Target,
) {
  const whole = withKnown(source, translated, known);
  return checkTranslation(source, whole, from, to);
}

/**
 * Asks Claude, or takes all from the original if the version says nothing new.
 * Throws if no answer passes the checks, or if no call is left for today.
 */
async function translate(ctx: ActionCtx, job: Job): Promise<Answer> {
  const { source, tags, original } = job;
  const known = knownOf(job);
  const language = original?.language;
  if (language && tags.length === 0) {
    const taken: Record<string, Text> = {};
    const targets = TARGETS.filter((to) => to !== language);
    for (const to of targets) {
      const parts = known[to];
      if (!parts || !isComplete(parts)) break;
      const whole = merged(source, null, parts, language, to);
      if (whole) taken[to] = whole;
    }
    if (targets.every((to) => taken[to])) {
      return { language, translations: taken, tags: [] };
    }
  }

  const use = await kitchenLimiter.limit(ctx, "translation");
  if (!use.ok) throw new Limited();
  const apiKey = env.ANTHROPIC_API_KEY!;
  return await ask(
    { apiKey },
    RULES,
    [
      tagged("recipe", textOf(source)),
      tagged("tags", tags),
      tagged("already_translated", known),
    ],
    object({
      language: text("Two-letter code of the original."),
      de: orNull(translationSchema),
      en: orNull(translationSchema),
      tags: list(text("German name of a tag.")),
    }),
    (given): Answer | null => {
      const answer = (given ?? {}) as Record<string, unknown>;
      if (typeof answer.language !== "string") return null;
      const from = primaryLanguage(answer.language);
      if (!/^[a-z]{2,3}$/.test(from)) return null;
      const names = answer.tags;
      if (!Array.isArray(names) || names.length !== tags.length) return null;
      const usable = names.every(
        (name) =>
          typeof name === "string" &&
          name.trim() !== "" &&
          name.length <= MAX_TAG_LENGTH,
      );
      if (!usable) return null;

      const translations: Record<string, Text> = {};
      for (const to of TARGETS) {
        if (to === from) continue;
        // Claude sends no timer as null.
        const value = withoutNullTimers(answer[to]);
        const checked = checkTranslation(source, value, from, to);
        if (!checked) return null;
        const parts = known[to];
        // If the original's words do not fit here, Claude's answer stands.
        const translated =
          (parts && merged(source, checked, parts, from, to)) || checked;
        translations[to] = translated;
      }
      return {
        language: from,
        translations,
        tags: tags.map((tag, index) => ({
          tag,
          de: (names[index] as string).trim(),
        })),
      };
    },
  );
}

function withoutNullTimers(value: unknown) {
  const { steps } = (value ?? {}) as { steps?: unknown };
  if (!Array.isArray(steps)) return value;
  return {
    ...(value as object),
    steps: steps.map((step: Record<string, unknown>) => {
      if (step?.timer !== null) return step;
      const { timer: _, ...rest } = step;
      return rest;
    }),
  };
}

/**
 * Translates one recipe, and first its original if that still lacks something,
 * so that a version takes over its words. Throws if it does not work.
 * False if there was nothing to do.
 */
async function translateOne(
  ctx: ActionCtx,
  recipeId: Id<"recipes">,
  force: boolean,
  /** An original that cannot be translated does not hold the version back. */
  alone: boolean,
): Promise<boolean> {
  const load = (): Promise<Job | null> =>
    ctx.runQuery(internal.translate.job, { recipeId, force });
  let job = await load();
  if (job?.parentId) {
    try {
      if (await translateOne(ctx, job.parentId, force, true)) {
        job = await load();
      }
    } catch (error) {
      if (!alone) throw error;
    }
  }
  if (!job) return false;
  const answer = await translate(ctx, job);
  await ctx.runMutation(internal.translate.save, {
    recipeId,
    source: job.source,
    force,
    originalTranslations: job.original?.translations,
    ...answer,
  });
  return true;
}

async function reportFailure(
  ctx: ActionCtx,
  recipeId: Id<"recipes">,
  error: unknown,
) {
  console.error(`Translation of recipe ${recipeId} failed`, error);
  await reportError(error, "translate:recipe");
  await ctx.runMutation(internal.translate.failed, { recipeId });
}

/** Scheduled after a save. Tries again a few times, then leaves it. */
export const recipe = internalAction({
  args: { recipeId: v.id("recipes"), attempt: v.number() },
  returns: v.null(),
  handler: async (ctx, { recipeId, attempt }) => {
    if (!env.ANTHROPIC_API_KEY) return null;
    const last = attempt >= MAX_ATTEMPTS;
    try {
      await translateOne(ctx, recipeId, false, last);
    } catch (error) {
      if (error instanceof Limited) {
        console.warn(`Recipe ${recipeId} waits for a translation backfill`);
        return null;
      }
      await reportFailure(ctx, recipeId, error);
      // Asking again would get the same no.
      if (!last && !(error instanceof Refusal)) {
        await ctx.scheduler.runAfter(
          RETRY_AFTER_MS[attempt - 1],
          internal.translate.recipe,
          { recipeId, attempt: attempt + 1 },
        );
      }
    }
    return null;
  },
});

/** The published recipes that `backfill` still has to do. */
export const pending = internalQuery({
  args: { retranslate: v.boolean() },
  returns: v.array(v.id("recipes")),
  handler: async (ctx, { retranslate }) => {
    const recipes = await ctx.db
      .query("recipes")
      .withIndex("by_visibility", (q) => q.eq("visibility", "public"))
      .take(MAX_RECIPES);
    const found: Doc<"recipes">[] = [];
    const named = new Set<string>();
    for (const recipe of recipes) {
      const redo =
        recipe.translationRevision === STALE ||
        (retranslate && recipe.translationRevision !== REVISION);
      if (!parseRecipe(recipe)) continue;
      if (redo || (await isMissing(ctx, recipe, named))) found.push(recipe);
    }
    // What failed goes last. Originals before their versions.
    return found
      .sort(
        (a, b) =>
          (a.translationFailedAt ?? 0) - (b.translationFailedAt ?? 0) ||
          Number(!!a.parentId) - Number(!!b.parentId),
      )
      .map(({ _id }) => _id);
  },
});

/**
 * Adds what is missing to published recipes, a few per run. With `retranslate`
 * it also redoes translations that are there, each one once per revision; the
 * old one stays until the new one passed the checks. A person runs it, again
 * until `left` is 0:
 * `npx convex run translate:backfill` or
 * `npx convex run translate:backfill '{"retranslate":true}'`.
 */
export const backfill = internalAction({
  args: {
    retranslate: v.optional(v.boolean()),
    limit: v.optional(v.number()),
  },
  returns: v.object({
    translated: v.number(),
    failed: v.number(),
    left: v.number(),
    /** The calls of the day are used up. */
    limited: v.optional(v.literal(true)),
  }),
  handler: async (ctx, { retranslate = false, limit = DEFAULT_PER_RUN }) => {
    if (!env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");
    const startedAt = Date.now();
    const pending: Id<"recipes">[] = await ctx.runQuery(
      internal.translate.pending,
      { retranslate },
    );
    const most = Math.min(Math.max(Math.floor(limit), 0), MAX_PER_RUN);
    let translated = 0;
    let failed = 0;
    let limited = false;
    for (const recipeId of pending) {
      if (translated + failed >= most) break;
      if (Date.now() - startedAt > LAST_START_MS) break;
      try {
        // False for one that was done along with a version of it.
        if (await translateOne(ctx, recipeId, retranslate, true)) translated++;
      } catch (error) {
        limited = error instanceof Limited;
        if (limited) break;
        failed++;
        await reportFailure(ctx, recipeId, error);
      }
    }
    const left: Id<"recipes">[] = await ctx.runQuery(
      internal.translate.pending,
      { retranslate },
    );
    return {
      translated,
      failed,
      left: left.length,
      ...(limited && { limited: true as const }),
    };
  },
});
