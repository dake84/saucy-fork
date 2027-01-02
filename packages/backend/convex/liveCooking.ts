/**
 * The owner's running cooking, so that a phone and a tablet show the same step
 * and timers. Only the owner reads and writes it; everyone else gets nothing.
 * One per cook, deleted a day after its last change.
 */
import { ConvexError, v, type Infer } from "convex/values";
import { findOwner } from "./accounts";
import { internal } from "./_generated/api";
import {
  internalMutation,
  mutation,
  query,
  type QueryCtx,
} from "./_generated/server";
import { isTexts, parseChange, parseRecipe, parseTimer } from "./cooking";
import { LIVE_FIELDS, nextCooking } from "./liveMerge";
import { parseLink } from "./planning";
import { liveSessionFields } from "./schema";
import { recordWrite } from "./writeAddresses";

const KEEP_MS = 24 * 60 * 60_000;
/** A step's timer lasts a day at most, and a change may add to it. */
const MAX_AHEAD_MS = 2 * 24 * 60 * 60_000;
/** Of the whole session as JSON, well below what a document may hold. */
const MAX_LENGTH = 200_000;

const sessionValidator = v.object(liveSessionFields);
type LiveSession = Infer<typeof sessionValidator>;

const fieldValidator = v.union(...LIVE_FIELDS.map((field) => v.literal(field)));

const findRunning = (ctx: QueryCtx, owner: string) =>
  ctx.db
    .query("liveCookings")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .unique();

const isId = (value: string) => value.length > 0 && value.length <= 64;

const isCount = (value: number, max: number) =>
  Number.isInteger(value) && value >= 0 && value <= max;

/** Bounds every part. Null if something is not as the app would send it. */
function check(session: LiveSession): LiveSession | null {
  if (JSON.stringify(session).length > MAX_LENGTH) return null;
  const { id, step, recipeId, sourceUrl, language, changes, marked } = session;
  const recipe = parseRecipe(session.recipe);
  const original = parseRecipe(session.original);
  const draft = session.draft && parseRecipe(session.draft);
  const usable =
    recipe &&
    original &&
    (session.draft === null || draft) &&
    isId(id) &&
    (recipeId === null || isId(recipeId)) &&
    (sourceUrl === undefined || parseLink(sourceUrl) !== undefined) &&
    (language === undefined || language.length <= 35) &&
    isCount(step, recipe.steps.length - 1) &&
    isCount(changes, 1000) &&
    marked.length <= 1000 &&
    marked.every((index) => isCount(index, recipe.steps.length - 1)) &&
    isTexts(session.notes, 20, 500) &&
    session.timers.length <= 20 &&
    session.timers.every(
      (timer) =>
        isId(timer.id) &&
        // A label as a step's timer has it.
        parseTimer({ label: timer.label, minutes: 1 }) !== null &&
        timer.endsAt >= 0 &&
        timer.endsAt <= Date.now() + MAX_AHEAD_MS,
    );
  if (!usable) return null;
  // A proposal that no longer fits the recipe is dropped, not refused.
  const proposal = session.proposal && parseChange(session.proposal, recipe);
  return {
    ...session,
    proposal: typeof proposal === "string" ? null : proposal,
  };
}

/** Null if nothing is running, and for anyone but the owner. */
export const current = query({
  args: {},
  returns: v.union(v.object({ session: sessionValidator }), v.null()),
  handler: async (ctx) => {
    const owner = await findOwner(ctx);
    const running = owner === null ? null : await findRunning(ctx, owner);
    return running && { session: running.session };
  },
});

/**
 * Of the running session only the `changed` fields are taken over, so that
 * what another device changed meanwhile stays; of the same field the last one
 * counts. Timers merge by id. With `replace`, another session takes the place
 * of the running one.
 */
export const save = mutation({
  args: {
    session: sessionValidator,
    changed: v.array(fieldValidator),
    timerIds: v.array(v.string()),
    replace: v.boolean(),
    over: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = await findOwner(ctx);
    if (owner === null) throw new ConvexError("Only for the owner.");
    const { changed, timerIds, session } = args;
    if (session.timers.length > 20) {
      throw new ConvexError("This cooking cannot be stored.");
    }
    if (changed.length > 20 || !isTexts(timerIds, 200, 64)) {
      throw new ConvexError("Too much at once.");
    }
    const running = await findRunning(ctx, owner);
    const next = nextCooking(running?.session ?? null, args);
    if (!next) return null;
    const checked = check(next);
    if (!checked) throw new ConvexError("This cooking cannot be stored.");
    const updatedAt = Date.now();
    if (running) {
      await ctx.db.replace("liveCookings", running._id, {
        owner,
        session: checked,
        updatedAt,
      });
    } else {
      const id = await ctx.db.insert("liveCookings", {
        owner,
        session: checked,
        updatedAt,
      });
      await ctx.scheduler.runAfter(KEEP_MS, internal.liveCooking.expire, {
        id,
      });
    }
    await recordWrite(ctx, owner, "cooking");
    return null;
  },
});

/** Scheduled once per document, and again while it is still in use. */
export const expire = internalMutation({
  args: { id: v.id("liveCookings") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const running = await ctx.db.get("liveCookings", id);
    if (!running) return null;
    const end = running.updatedAt + KEEP_MS;
    if (end <= Date.now()) await ctx.db.delete("liveCookings", id);
    else await ctx.scheduler.runAt(end, internal.liveCooking.expire, { id });
    return null;
  },
});
