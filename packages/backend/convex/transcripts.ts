import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { OWNER } from "./recipes";
import { transcriptFields } from "./schema";

const KEEP_MS = 30 * 24 * 60 * 60_000;
const BATCH = 500;

/** Stores what was said. A repeated request does not store anything twice. */
export const add = internalMutation({
  args: { sessionId: v.string(), lines: v.array(v.object(transcriptFields)) },
  returns: v.null(),
  handler: async (ctx, { sessionId, lines }) => {
    for (const line of lines) {
      const stored = await ctx.db
        .query("transcripts")
        .withIndex("by_owner_and_session_and_at", (q) =>
          q.eq("owner", OWNER).eq("sessionId", sessionId).eq("at", line.at),
        )
        .first();
      if (stored) continue;
      await ctx.db.insert("transcripts", { owner: OWNER, sessionId, ...line });
    }
    return null;
  },
});

/** Deletes everything older than 30 days, in batches. */
export const expire = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const old = await ctx.db
      .query("transcripts")
      .withIndex("by_creation_time", (q) =>
        q.lt("_creationTime", Date.now() - KEEP_MS),
      )
      .take(BATCH);
    for (const { _id } of old) await ctx.db.delete("transcripts", _id);
    if (old.length === BATCH) {
      await ctx.scheduler.runAfter(0, internal.transcripts.expire, {});
    }
    return null;
  },
});
