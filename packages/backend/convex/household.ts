import { v } from "convex/values";
import {
  internalMutation,
  env,
  internalQuery,
  type QueryCtx,
} from "./_generated/server";
import { findProfile } from "./accounts";
import { OWNER } from "./recipes";
import { householdFields } from "./schema";

// Private: who eats here is nobody else's business. Only `showName` has an
// effect on the public site.

export const findHousehold = (ctx: QueryCtx) =>
  ctx.db
    .query("households")
    .withIndex("by_owner", (q) => q.eq("owner", OWNER))
    .unique();

/** The name the owner goes by on the site. They get one on the first visit. */
export async function findCookName(ctx: QueryCtx): Promise<string | null> {
  const userId = env.OWNER_WORKOS_USER_ID;
  const profile = userId ? await findProfile(ctx, userId) : null;
  return profile && !profile.deleted ? profile.name : null;
}

export const cookName = internalQuery({
  args: {},
  returns: v.union(v.string(), v.null()),
  handler: (ctx) => findCookName(ctx),
});

export async function readSettings(ctx: QueryCtx) {
  const found = await findHousehold(ctx);
  if (!found) return null;
  const { about, reading, showName } = found;
  return { about, reading, showName };
}

export const get = internalQuery({
  args: {},
  returns: v.union(v.object(householdFields), v.null()),
  handler: (ctx) => readSettings(ctx),
});

export const save = internalMutation({
  args: householdFields,
  returns: v.null(),
  handler: async (ctx, household) => {
    const found = await findHousehold(ctx);
    if (found) await ctx.db.patch("households", found._id, household);
    else await ctx.db.insert("households", { owner: OWNER, ...household });
    return null;
  },
});
