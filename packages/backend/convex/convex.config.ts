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
    // treg team token for Nano Banana product photo generation.
    TREG_TOKEN: v.optional(v.string()),
    // Accounts for both apps. With "none", the site has no visitor accounts
    // and nobody can use the kitchen app.
    // Required, because Convex refuses an auth config with an unset variable.
    WORKOS_CLIENT_ID: v.string(),
    // The `iss` of its access tokens. It can name another client than
    // WORKOS_CLIENT_ID, so it is not derived from that. Unused with "none".
    WORKOS_ISSUER: v.optional(v.string()),
    // Used only to delete a visitor's account when they ask for it.
    WORKOS_API_KEY: v.optional(v.string()),
    // The WorkOS user (`user_…`) who cooks in the kitchen app and may delete
    // any comment.
    OWNER_WORKOS_USER_ID: v.optional(v.string()),
    // A second cook for UI tests. Unset in production.
    TEST_COOK_WORKOS_USER_ID: v.optional(v.string()),
  },
});

app.use(rateLimiter);
app.use(staticHosting, { name: "siteHosting", httpPrefix: "/" });
app.use(staticHosting, { name: "kitchenHosting", httpPrefix: "/kitchen/" });

export default app;
