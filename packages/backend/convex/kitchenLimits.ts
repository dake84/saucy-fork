/**
 * What the owner may use of the paid services. This bounds the bill when their
 * session is stolen or the app misbehaves. Guests have limits of their own, in
 * demoLimits.ts.
 */
import { DAY, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

// The capacity covers a long cooking, the rate is what comes back over a day.
export const kitchenLimiter = new RateLimiter(components.rateLimiter, {
  chat: { kind: "token bucket", rate: 1000, period: DAY, capacity: 150 },
  // Speech output reconnects after a pause, so it needs about one per answer.
  tts: { kind: "token bucket", rate: 1000, period: DAY, capacity: 150 },
  // Each one allows up to an hour of listening.
  streaming: { kind: "token bucket", rate: 100, period: DAY, capacity: 40 },
  productPhoto: { kind: "token bucket", rate: 40, period: DAY, capacity: 10 },
  // One per recipe that `translate.ts` asks Claude about. Of its own, so that
  // translations leave the chat alone. The capacity covers a few backfill runs.
  translation: { kind: "token bucket", rate: 200, period: DAY, capacity: 60 },
  // One per page that Firecrawl reads. A fixed window, so a day has no more.
  link: { kind: "fixed window", rate: 40, period: DAY },
});

export type PaidService =
  "chat" | "tts" | "streaming" | "productPhoto" | "link";
