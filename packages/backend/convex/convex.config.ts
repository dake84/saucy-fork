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
    // Stand-in until WorkOS login exists: guards the paid endpoints.
    PROTOTYPE_PASSCODE: v.optional(v.string()),
    // Visitor accounts on the recipe site, or "none" to run without them.
    // Required, because Convex refuses an auth config with an unset variable.
    WORKOS_CLIENT_ID: v.string(),
    // The `iss` of its access tokens. It can name another client than
    // WORKOS_CLIENT_ID, so it is not derived from that. Unused with "none".
    WORKOS_ISSUER: v.optional(v.string()),
    // Used only to delete a visitor's account when they ask for it.
    WORKOS_API_KEY: v.optional(v.string()),
    // The WorkOS user (`user_…`) who may delete any comment.
    OWNER_WORKOS_USER_ID: v.optional(v.string()),
  },
});

app.use(rateLimiter);
app.use(staticHosting, { name: "siteHosting", httpPrefix: "/" });
app.use(staticHosting, { name: "kitchenHosting", httpPrefix: "/kitchen/" });

export default app;
