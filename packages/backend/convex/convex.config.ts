import { defineApp } from "convex/server";
import { v } from "convex/values";

export default defineApp({
  env: {
    ANTHROPIC_API_KEY: v.optional(v.string()),
    ASSEMBLYAI_API_KEY: v.optional(v.string()),
    // treg team token for Nano Banana product photo generation.
    TREG_TOKEN: v.optional(v.string()),
    // Stand-in until WorkOS login exists: guards the paid endpoints.
    PROTOTYPE_PASSCODE: v.optional(v.string()),
  },
});
