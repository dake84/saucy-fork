import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { LINE_LENGTH, MAX_LINES } from "./planning";
import { OWNER } from "./recipes";

/**
 * Keeps the questions and answers of a cooking with the version that came out
 * of it, before the transcript expires. Overheard sentences and commands such
 * as "next" stay out. Saved again, the talk replaces the one before.
 */
export const keepCooking = internalMutation({
  args: { sessionId: v.string(), recipeId: v.id("recipes") },
  returns: v.null(),
  handler: async (ctx, { sessionId, recipeId }) => {
    // Deleted within the minute since the cooking ended.
    if (!(await ctx.db.get("recipes", recipeId))) return null;
    const said = await ctx.db
      .query("transcripts")
      .withIndex("by_owner_and_session_and_at", (q) =>
        q.eq("owner", OWNER).eq("sessionId", sessionId),
      )
      .order("desc")
      .take(300);
    const lines = said
      .filter(({ outcome }) => outcome === "question" || outcome === "answer")
      .slice(0, MAX_LINES)
      .reverse()
      .map(({ role, text }) => ({ role, text: text.slice(0, LINE_LENGTH) }));
    if (lines.length === 0) return null;
    const before = await ctx.db
      .query("talks")
      .withIndex("by_recipe", (q) => q.eq("recipeId", recipeId))
      .take(10);
    for (const { _id } of before) await ctx.db.delete("talks", _id);
    await ctx.db.insert("talks", { owner: OWNER, recipeId, lines });
    return null;
  },
});
