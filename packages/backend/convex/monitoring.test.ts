/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { internal } from "./_generated/api";
import { cleanEvent, cleanMessage } from "./errorReports";
import { reportError } from "./monitoring";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const sent = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

beforeEach(() => {
  sent.mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", sent);
  vi.stubEnv("SENTRY_DSN", "https://publickey@o1.ingest.example/42");
  vi.stubEnv("SENTRY_ENVIRONMENT", "staging");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sent.mockReset();
});

const lastEvent = () =>
  JSON.parse((sent.mock.lastCall![1].body as string).split("\n")[2]);

test("sends a test error with the environment and no user", async () => {
  const t = convexTest(schema, modules);
  expect(await t.action(internal.monitoring.testError, {})).toBe("sent");
  expect(sent.mock.lastCall![0]).toBe(
    "https://o1.ingest.example/api/42/envelope/?sentry_version=7&sentry_key=publickey",
  );
  const event = lastEvent();
  expect(event.environment).toBe("staging");
  expect(event.tags).toEqual({ app: "backend", func: "monitoring:testError" });
  expect(event.exception.values[0].value).toBe("Sentry test error");
  expect(event.exception.values[0].stacktrace.frames.length).toBeGreaterThan(0);
  expect(event.sdk.settings.infer_ip).toBe("never");
  for (const key of ["user", "request", "breadcrumbs", "extra", "contexts"]) {
    expect(event).not.toHaveProperty(key);
  }
});

test("is off without a DSN and never fails", async () => {
  vi.stubEnv("SENTRY_DSN", "");
  expect(await reportError(new Error("x"), "f")).toBe(false);
  vi.stubEnv("SENTRY_DSN", "not a dsn");
  expect(await reportError(new Error("x"), "f")).toBe(false);
  expect(sent).not.toHaveBeenCalled();
  vi.stubEnv("SENTRY_DSN", "https://publickey@o1.ingest.example/42");
  sent.mockRejectedValue(new Error("offline"));
  expect(await reportError(new Error("x"), "f")).toBe(false);
});

test("reports what a route does not catch, without the request", async () => {
  vi.stubEnv("OWNER_WORKOS_USER_ID", "user_owner");
  vi.stubEnv("ASSEMBLYAI_API_KEY", "secret-key");
  // AssemblyAI cannot be reached, which the route does not catch.
  sent.mockRejectedValueOnce(new TypeError("fetch failed"));
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  await t
    .withIdentity({ subject: "user_owner" })
    .fetch("/token?product=tts", { method: "POST" })
    .catch(() => {});
  const event = lastEvent();
  expect(event.tags.func).toBe("http:/token");
  expect(event.exception.values[0].value).toBe("fetch failed");
  expect(JSON.stringify(event)).not.toMatch(/user_owner|secret-key|product/);
});

test("leaves out expected refusals", async () => {
  expect(await reportError(new ConvexError("Please sign in."), "f")).toBe(
    false,
  );
  expect(sent).not.toHaveBeenCalled();
});

test.each([
  `Unexpected token 'I', "I am allergic to nuts" is not valid JSON`,
  `400 {"type":"error","message":"I am allergic to nuts"}`,
  "Image generation failed (500): I am allergic to nuts",
  `ArgumentValidationError: Path: .note Value: "I am allergic to nuts"`,
  "Non-Error promise rejection captured with value: I am allergic to nuts",
  "Could not save 'I am allergic to nuts",
  "Could not save `I am allergic to nuts`",
])("removes what a cook wrote: %s", (message) => {
  expect(cleanMessage(message)).not.toContain("nuts");
});

test("removes addresses, ids and keys, keeps the rest", () => {
  expect(
    cleanMessage(
      "cook@example.org at 10.1.2.3 can't open jd7f8a9s0d1f2g3h4j5k6l7m on /x?code=abc",
    ),
  ).toBe("… at … can't open … on /x");
  expect(
    cleanMessage(
      "[CONVEX M(reviews:add)] [Request ID: 1a2b] Server Error\n  Uncaught Error: Too long\n    at handler",
    ),
  ).toBe("[CONVEX M(reviews:add)] Server Error Uncaught Error: Too long");
});

test("keeps nothing but the allowed parts of an event", () => {
  const event = cleanEvent(
    {
      user: { id: "user_1", ip_address: "{{auto}}" },
      request: { url: "https://x.example/?q=nuts" },
      breadcrumbs: [{ message: "nuts" }],
      extra: { note: "nuts" },
      contexts: { state: { note: "nuts" } },
      exception: {
        values: [
          {
            type: "Error",
            value: "Broke",
            stacktrace: {
              frames: [
                { filename: "https://x.example/a.js?code=nuts", vars: {} },
              ],
            },
          },
        ],
      },
    } as unknown as Parameters<typeof cleanEvent>[0],
    "site",
  );
  const text = JSON.stringify(event);
  expect(text).not.toContain("nuts");
  expect(text).not.toContain("user_1");
  expect(event.tags).toEqual({ app: "site" });
});
