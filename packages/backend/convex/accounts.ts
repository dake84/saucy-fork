/**
 * Visitor accounts on the recipe site. WorkOS knows who somebody is, we keep
 * only what the site shows or remembers: a display name and a language.
 */
import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import {
  action,
  env,
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { kitchenName } from "./kitchenNames";
import { NAME_LENGTH } from "./reviewLimits";
import { reportError } from "./monitoring";
import { visitorMessage } from "./visitorMessages";
import { forgetAddresses, recordWrite } from "./writeAddresses";

const limiter = new RateLimiter(components.rateLimiter, {
  profile: { kind: "token bucket", rate: 30, period: HOUR, capacity: 10 },
});

/** Per run, so that a busy account stays within one transaction's limits. */
const BATCH = 100;

export const isOwner = (userId: string) =>
  env.OWNER_WORKOS_USER_ID !== undefined &&
  env.OWNER_WORKOS_USER_ID !== "" &&
  env.OWNER_WORKOS_USER_ID === userId;

/** The caller's user id if it is the owner, else null. */
export async function findOwner(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  return identity && isOwner(identity.subject) ? identity.subject : null;
}

/** Whose dish photos fall back to Nano Banana, see dishPhoto.ts. */
export const isPremium = (userId: string) =>
  (env.PREMIUM_WORKOS_USER_IDS ?? "")
    .split(",")
    .some((id) => id.trim() !== "" && id.trim() === userId);

export const findProfile = (ctx: QueryCtx, userId: string) =>
  ctx.db
    .query("profiles")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();

/** The caller's profile, created with a made-up name on the first visit. */
export async function ownProfile(ctx: MutationCtx, userId: string) {
  const found = await findProfile(ctx, userId);
  if (found) {
    // A token stays valid for a few minutes after its account is gone.
    if (found.deleted) throw new ConvexError(visitorMessage("accountDeleted"));
    return found;
  }
  const id = await ctx.db.insert("profiles", { userId, name: kitchenName() });
  return (await ctx.db.get("profiles", id))!;
}

async function requireUser(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError(visitorMessage("signIn"));
  return identity.subject;
}

export const me = query({
  args: {},
  returns: v.union(
    v.object({
      name: v.string(),
      language: v.union(v.string(), v.null()),
      canDelete: v.boolean(),
    }),
    v.null(),
  ),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const profile = await findProfile(ctx, identity.subject);
    if (!profile || profile.deleted) return null;
    return {
      name: profile.name,
      language: profile.language ?? null,
      canDelete: !isOwner(identity.subject),
    };
  },
});

/** Called after signing in. Safe to repeat. */
export const join = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    if (!(await findProfile(ctx, userId))) {
      await ownProfile(ctx, userId);
      await recordWrite(ctx, userId, "account");
    }
    return null;
  },
});

export const update = mutation({
  args: { name: v.optional(v.string()), language: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const name = args.name?.trim();
    if (name !== undefined && (!name || name.length > NAME_LENGTH)) {
      throw new ConvexError(visitorMessage("nameLength", NAME_LENGTH));
    }
    const { language } = args;
    if (
      language !== undefined &&
      (language.length > 35 || !/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/.test(language))
    ) {
      throw new ConvexError(visitorMessage("languageCode"));
    }
    const limit = await limiter.limit(ctx, "profile", { key: userId });
    if (!limit.ok) {
      throw new ConvexError(visitorMessage("manyChanges"));
    }
    const profile = await ownProfile(ctx, userId);
    await ctx.db.patch("profiles", profile._id, {
      ...(name !== undefined && { name }),
      ...(language !== undefined && { language }),
    });
    await recordWrite(ctx, userId, "account");
    return null;
  },
});

/**
 * Deletes the account at WorkOS and everything that leads to the person.
 * Ratings and comments stay, under a made-up name.
 */
export const remove = action({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError(visitorMessage("signIn"));
    const userId = identity.subject;
    if (isOwner(userId)) {
      throw new ConvexError(visitorMessage("ownerAccount"));
    }
    const key = env.WORKOS_API_KEY;
    if (!key) throw new ConvexError(visitorMessage("noDeletion"));
    const again = await ctx.runMutation(internal.accounts.startRemoval, {
      userId,
    });
    // Before our own data, because a refusal must leave everything as it was.
    const response = await fetch(
      `https://api.workos.com/user_management/users/${encodeURIComponent(userId)}`,
      { method: "DELETE", headers: { Authorization: `Bearer ${key}` } },
    );
    // On 404 an earlier attempt got through and broke off afterwards. On the
    // first attempt it is a refusal: a key of another environment does not find
    // the user.
    const { ok, status } = response;
    if (!ok && !(again && status === 404)) {
      console.error(`WorkOS: deleting a user failed, ${status}`);
      const problem = new Error(`WorkOS answered ${status} to a deletion`);
      await reportError(problem, "accounts:remove");
      if (!again && status < 500) {
        await ctx.runMutation(internal.accounts.cancelRemoval, { userId });
      }
      throw new ConvexError(visitorMessage("deletionFailed"));
    }
    await ctx.runMutation(internal.accounts.anonymize, {
      userId,
      author: `deleted:${crypto.randomUUID()}`,
      name: kitchenName(),
    });
    return null;
  },
});

/** Notes that a deletion begins. True if an earlier one did not finish. */
export const startRemoval = internalMutation({
  args: { userId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { userId }) => {
    const profile = await ownProfile(ctx, userId);
    // Goes with the account, and stays if the deletion is refused.
    await recordWrite(ctx, userId, "account");
    if (profile.deleting) return true;
    await ctx.db.patch("profiles", profile._id, { deleting: true });
    return false;
  },
});

/** WorkOS refused, so the account is still there. */
export const cancelRemoval = internalMutation({
  args: { userId: v.string() },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const profile = await findProfile(ctx, userId);
    if (profile) {
      await ctx.db.patch("profiles", profile._id, { deleting: undefined });
    }
    return null;
  },
});

/** Cuts the link between an account and what it wrote, batch by batch. */
export const anonymize = internalMutation({
  args: { userId: v.string(), author: v.string(), name: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { userId, author, name } = args;
    const comments = await ctx.db
      .query("comments")
      .withIndex("by_author", (q) => q.eq("author", userId))
      .take(BATCH);
    for (const { _id } of comments) {
      await ctx.db.patch("comments", _id, { author, name });
    }
    const ratings = await ctx.db
      .query("ratings")
      .withIndex("by_author", (q) => q.eq("author", userId))
      .take(BATCH);
    for (const { _id } of ratings) {
      await ctx.db.patch("ratings", _id, { author });
    }

    const moreAddresses = await forgetAddresses(ctx, userId);
    const profile = await findProfile(ctx, userId);
    if (!profile?.deleted) {
      // Kept empty for a while, so an open tab cannot bring the account back.
      const empty = { userId, name: "", deleted: true };
      if (profile) await ctx.db.replace("profiles", profile._id, empty);
      else await ctx.db.insert("profiles", empty);
      await ctx.scheduler.runAfter(HOUR, internal.accounts.forget, { userId });
    }

    if (
      comments.length === BATCH ||
      ratings.length === BATCH ||
      moreAddresses
    ) {
      await ctx.scheduler.runAfter(0, internal.accounts.anonymize, args);
    }
    return null;
  },
});

export const forget = internalMutation({
  args: { userId: v.string() },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const profile = await findProfile(ctx, userId);
    if (profile?.deleted) await ctx.db.delete("profiles", profile._id);
    // A token that was still valid may have written after the deletion.
    if (await forgetAddresses(ctx, userId)) {
      await ctx.scheduler.runAfter(0, internal.accounts.forget, { userId });
    }
    return null;
  },
});
