/** Counts what guests use, before anything paid is started. */
import { calculateRateLimit, DAY, RateLimiter } from "@convex-dev/rate-limiter";
import { v } from "convex/values";
import { components } from "./_generated/api";
import {
  internalMutation,
  internalQuery,
  type QueryCtx,
} from "./_generated/server";
import { DEMO_LIMITS, type DemoKind } from "./demoLimits";
import { recordWrite } from "./writeAddresses";

/** Fixed windows that start at midnight UTC. */
const daily = (rate: number) => ({
  kind: "fixed window" as const,
  rate,
  period: DAY,
  start: 0,
});

const limiter = new RateLimiter(components.rateLimiter, {
  "demo:voice:account": daily(DEMO_LIMITS.voice.account),
  "demo:voice:everyone": daily(DEMO_LIMITS.voice.everyone),
  "demo:speech:account": daily(DEMO_LIMITS.speech.account),
  "demo:speech:everyone": daily(DEMO_LIMITS.speech.everyone),
  "demo:claude:account": daily(DEMO_LIMITS.claude.account),
  "demo:claude:everyone": daily(DEMO_LIMITS.claude.everyone),
  "demo:link:account": daily(DEMO_LIMITS.link.account),
  "demo:link:everyone": daily(DEMO_LIMITS.link.everyone),
});

const kindValidator = v.union(
  v.literal("voice"),
  v.literal("speech"),
  v.literal("claude"),
  v.literal("link"),
);

/** What is left today: the less of the account's own and everyone's. */
async function leftOf(ctx: QueryCtx, userId: string, kind: DemoKind) {
  const values = await Promise.all([
    limiter.getValue(ctx, `demo:${kind}:account`, { key: userId }),
    limiter.getValue(ctx, `demo:${kind}:everyone`),
  ]);
  const now = Date.now();
  return Math.max(
    0,
    Math.min(
      ...values.map(
        ({ value, ts, config }) =>
          calculateRateLimit({ value, ts }, config, now).value,
      ),
    ),
  );
}

/** Takes from both limits, or from neither. */
export const spend = internalMutation({
  args: { userId: v.string(), kind: kindValidator, amount: v.number() },
  returns: v.union(
    v.object({ ok: v.literal(true), left: v.number() }),
    v.object({
      ok: v.literal(false),
      retryAfter: v.number(),
      /** The limit of all guests together is reached, not the account's. */
      everyone: v.boolean(),
    }),
  ),
  handler: async (ctx, { userId, kind, amount }) => {
    const own = { key: userId, count: amount };
    const mine = await limiter.check(ctx, `demo:${kind}:account`, own);
    if (!mine.ok) {
      return {
        ok: false as const,
        retryAfter: mine.retryAfter,
        everyone: false,
      };
    }
    const all = { count: amount };
    const shared = await limiter.check(ctx, `demo:${kind}:everyone`, all);
    if (!shared.ok) {
      return {
        ok: false as const,
        retryAfter: shared.retryAfter,
        everyone: true,
      };
    }
    await limiter.limit(ctx, `demo:${kind}:account`, own);
    await limiter.limit(ctx, `demo:${kind}:everyone`, all);
    await recordWrite(ctx, userId, "usage");
    return { ok: true as const, left: await leftOf(ctx, userId, kind) };
  },
});

/** Seconds of listening a guest can still be granted today. */
export const voiceLeft = internalQuery({
  args: { userId: v.string() },
  returns: v.number(),
  handler: (ctx, { userId }) => leftOf(ctx, userId, "voice"),
});
