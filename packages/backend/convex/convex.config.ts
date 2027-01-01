import r2 from "@convex-dev/r2/convex.config.js";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import staticHosting from "@convex-dev/static-hosting/convex.config";
import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  // The hosted sites own the root, so our own HTTP routes live under /api.
  httpPrefix: "/api",
  env: {
    ANTHROPIC_API_KEY: v.optional(v.string()),
    ASSEMBLYAI_API_KEY: v.optional(v.string()),
    // treg team token for dish photo generation.
    TREG_TOKEN: v.optional(v.string()),
    // Reads a recipe page behind a link, see link.ts. Off without.
    FIRECRAWL_API_KEY: v.optional(v.string()),
    // WorkOS users (`user_…`, comma-separated) who get a dish photo from Nano
    // Banana when GPT Image fails. Without, nobody does.
    PREMIUM_WORKOS_USER_IDS: v.optional(v.string()),
    // Accounts for both apps. With "none", the site has no visitor accounts
    // and the kitchen app only shows recipes.
    // Required, because Convex refuses an auth config with an unset variable.
    WORKOS_CLIENT_ID: v.string(),
    // The `iss` of its access tokens. It can name another client than
    // WORKOS_CLIENT_ID, so it is not derived from that. Unused with "none".
    WORKOS_ISSUER: v.optional(v.string()),
    // Used only to delete a visitor's account when they ask for it.
    WORKOS_API_KEY: v.optional(v.string()),
    // The WorkOS user (`user_…`) whose kitchen this is and who may delete any
    // comment. Every other account is a guest of the demo, see demoLimits.ts.
    OWNER_WORKOS_USER_ID: v.optional(v.string()),
    // Where errors of the backend go, see monitoring.ts. Off without.
    SENTRY_DSN: v.optional(v.string()),
    SENTRY_ENVIRONMENT: v.optional(v.string()),
    // Cloudflare R2 for dish photos, see photoStore.ts. Without these, photos
    // stay in Convex storage.
    R2_ENDPOINT: v.optional(v.string()),
    R2_ACCESS_KEY_ID: v.optional(v.string()),
    R2_SECRET_ACCESS_KEY: v.optional(v.string()),
    R2_PUBLIC_BUCKET: v.optional(v.string()),
    R2_PRIVATE_BUCKET: v.optional(v.string()),
    // Where the public bucket is served from: its r2.dev address or a domain.
    R2_PUBLIC_URL: v.optional(v.string()),
  },
});

// One mount per bucket. The component takes its credentials from its env, so
// that no call has to pass them: what it retries, it keeps in the database.
const r2Env = {
  R2_ENDPOINT: app.env.R2_ENDPOINT,
  R2_ACCESS_KEY_ID: app.env.R2_ACCESS_KEY_ID,
  R2_SECRET_ACCESS_KEY: app.env.R2_SECRET_ACCESS_KEY,
};
app.use(r2, {
  name: "r2Public",
  env: { ...r2Env, R2_BUCKET: app.env.R2_PUBLIC_BUCKET },
});
app.use(r2, {
  name: "r2Private",
  env: { ...r2Env, R2_BUCKET: app.env.R2_PRIVATE_BUCKET },
});
app.use(rateLimiter);
app.use(staticHosting, { name: "siteHosting", httpPrefix: "/" });
app.use(staticHosting, { name: "kitchenHosting", httpPrefix: "/kitchen/" });

export default app;
