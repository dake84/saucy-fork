import { defineConfig } from "vitest/config";

/** Calls the real Claude, which costs money. Run by hand only, never in CI. */
export default defineConfig({
  test: {
    include: ["scripts/*.live.ts"],
    environment: "node",
    testTimeout: 180_000,
  },
});
