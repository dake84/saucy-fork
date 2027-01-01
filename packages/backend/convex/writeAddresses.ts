/**
 * The IP address of whoever writes something, kept for 30 days to look into
 * abuse. No function returns it, it is not logged and not sent to Sentry.
 */
import { v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { writeKindValidator } from "./schema";

const KEEP_MS = 30 * 24 * 60 * 60_000;
const BATCH = 500;

/**
 * Stores where this request came from, in the transaction that writes. The
 * address is the one the server saw, never one the client names.
 */
export async function recordWrite(
  ctx: MutationCtx,
  userId: string,
  kind: Infer<typeof writeKindValidator>,
) {
  const { ip } = await ctx.meta.getRequestMetadata();
  // Scheduled functions and the like have none.
  if (!ip) return;
  await ctx.db.insert("writeAddresses", { userId, kind, ip });
}

/** For HTTP routes, before they write. */
export const record = internalMutation({
  args: { kind: writeKindValidator },
  returns: v.null(),
  handler: async (ctx, { kind }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity) await recordWrite(ctx, identity.subject, kind);
    return null;
  },
});

/** Deletes one batch of an account's addresses. True if there may be more. */
export async function forgetAddresses(ctx: MutationCtx, userId: string) {
  const found = await ctx.db
    .query("writeAddresses")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(BATCH);
  for (const { _id } of found) await ctx.db.delete("writeAddresses", _id);
  return found.length === BATCH;
}

/** Deletes everything older than 30 days, in batches. */
export const expire = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const old = await ctx.db
      .query("writeAddresses")
      .withIndex("by_creation_time", (q) =>
        q.lt("_creationTime", Date.now() - KEEP_MS),
      )
      .take(BATCH);
    for (const { _id } of old) await ctx.db.delete("writeAddresses", _id);
    if (old.length === BATCH) {
      await ctx.scheduler.runAfter(0, internal.writeAddresses.expire, {});
    }
    return null;
  },
});
