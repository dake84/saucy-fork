/**
 * Ratings and comments on published recipes. Anyone reads them; writing needs
 * a visitor account. Each belongs to one version, not to the whole dish.
 */
import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import {
  paginationOptsValidator,
  paginationResultValidator,
} from "convex/server";
import { ConvexError, v } from "convex/values";
import { findProfile, isOwner, ownProfile } from "./accounts";
import { components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { COMMENT_LENGTH } from "./reviewLimits";
import { getPublished } from "./site";
import { visitorMessage } from "./visitorMessages";
import { recordWrite } from "./writeAddresses";

const limiter = new RateLimiter(components.rateLimiter, {
  comment: { kind: "token bucket", rate: 10, period: HOUR, capacity: 3 },
  rate: { kind: "token bucket", rate: 60, period: HOUR, capacity: 20 },
  // All accounts together, so many new accounts cannot flood the site.
  allComments: { kind: "token bucket", rate: 200, period: HOUR, capacity: 60 },
});

type Visitor = {
  /** Never leaves the backend. */
  author: string;
  isOwner: boolean;
};

async function getVisitor(ctx: QueryCtx): Promise<Visitor | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return { author: identity.subject, isOwner: isOwner(identity.subject) };
}

/** Checks that a signed-in visitor writes to a published recipe. */
async function requireVisitor(ctx: MutationCtx, recipeId: Id<"recipes">) {
  const visitor = await getVisitor(ctx);
  if (!visitor) throw new ConvexError(visitorMessage("signIn"));
  const recipe = await getPublished(ctx, recipeId);
  if (!recipe) throw new ConvexError(visitorMessage("unpublished"));
  const profile = await ownProfile(ctx, visitor.author);
  return { visitor, recipe, profile };
}

const tooFast = (retryAfter: number) => {
  const minutes = Math.max(1, Math.ceil(retryAfter / 60_000));
  return new ConvexError(visitorMessage("tooFast", minutes));
};

/** What the signed-in visitor did here. Null when signed out. */
export const mine = query({
  args: { recipeId: v.id("recipes") },
  returns: v.union(
    v.object({ stars: v.union(v.number(), v.null()) }),
    v.null(),
  ),
  handler: async (ctx, { recipeId }) => {
    const visitor = await getVisitor(ctx);
    if (!visitor) return null;
    const rating = await ctx.db
      .query("ratings")
      .withIndex("by_recipe_and_author", (q) =>
        q.eq("recipeId", recipeId).eq("author", visitor.author),
      )
      .unique();
    return { stars: rating?.stars ?? null };
  },
});

/** Rates a version, or changes the visitor's earlier rating of it. */
export const rate = mutation({
  args: { recipeId: v.id("recipes"), stars: v.number() },
  returns: v.null(),
  handler: async (ctx, { recipeId, stars }) => {
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      throw new ConvexError(visitorMessage("stars"));
    }
    const { visitor, recipe } = await requireVisitor(ctx, recipeId);
    const { author } = visitor;
    const limit = await limiter.limit(ctx, "rate", { key: author });
    if (!limit.ok) throw tooFast(limit.retryAfter);

    const earlier = await ctx.db
      .query("ratings")
      .withIndex("by_recipe_and_author", (q) =>
        q.eq("recipeId", recipeId).eq("author", author),
      )
      .unique();
    if (earlier) await ctx.db.patch("ratings", earlier._id, { stars });
    else await ctx.db.insert("ratings", { recipeId, author, stars });

    const { count, sum } = recipe.ratings ?? { count: 0, sum: 0 };
    await ctx.db.patch("recipes", recipeId, {
      ratings: {
        count: count + (earlier ? 0 : 1),
        sum: sum + stars - (earlier?.stars ?? 0),
      },
    });
    await recordWrite(ctx, author, "rating");
    return null;
  },
});

/** The comments on a version, newest first. */
export const comments = query({
  args: { recipeId: v.id("recipes"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({
      _id: v.id("comments"),
      _creationTime: v.number(),
      name: v.string(),
      text: v.string(),
      canDelete: v.boolean(),
    }),
  ),
  handler: async (ctx, { recipeId, paginationOpts }) => {
    if (!(await getPublished(ctx, recipeId))) {
      return { page: [], isDone: true, continueCursor: "" };
    }
    const visitor = await getVisitor(ctx);
    const result = await ctx.db
      .query("comments")
      .withIndex("by_recipe", (q) => q.eq("recipeId", recipeId))
      .order("desc")
      .paginate({
        ...paginationOpts,
        numItems: Math.min(paginationOpts.numItems, 50),
      });
    // The current display names, so renaming also reaches older comments.
    const names = new Map<string, string>();
    for (const author of new Set(result.page.map((c) => c.author))) {
      const profile = await findProfile(ctx, author);
      if (profile && !profile.deleted) names.set(author, profile.name);
    }
    return {
      ...result,
      page: result.page.map(({ _id, _creationTime, name, text, author }) => ({
        _id,
        _creationTime,
        name: names.get(author) ?? name,
        text,
        canDelete:
          visitor !== null && (visitor.isOwner || visitor.author === author),
      })),
    };
  },
});

export const addComment = mutation({
  args: { recipeId: v.id("recipes"), text: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const text = args.text.trim();
    if (!text) throw new ConvexError(visitorMessage("noComment"));
    if (text.length > COMMENT_LENGTH) {
      throw new ConvexError(visitorMessage("commentLength", COMMENT_LENGTH));
    }
    const { recipeId } = args;
    const { visitor, profile } = await requireVisitor(ctx, recipeId);
    const { author } = visitor;
    const own = await limiter.limit(ctx, "comment", { key: author });
    if (!own.ok) throw tooFast(own.retryAfter);
    const all = await limiter.limit(ctx, "allComments");
    if (!all.ok) throw tooFast(all.retryAfter);
    const { name } = profile;
    await ctx.db.insert("comments", { recipeId, author, name, text });
    await recordWrite(ctx, author, "comment");
    return null;
  },
});

/** Visitors delete their own comments, the owner deletes any. */
export const removeComment = mutation({
  args: { commentId: v.id("comments") },
  returns: v.null(),
  handler: async (ctx, { commentId }) => {
    const visitor = await getVisitor(ctx);
    if (!visitor) throw new ConvexError(visitorMessage("signIn"));
    const comment = await ctx.db.get("comments", commentId);
    if (!comment) return null;
    if (!visitor.isOwner && comment.author !== visitor.author) {
      throw new ConvexError(visitorMessage("notYourComment"));
    }
    await ctx.db.delete("comments", commentId);
    await recordWrite(ctx, visitor.author, "comment");
    return null;
  },
});
