// Sends the errors of the backend to Sentry. Without SENTRY_DSN it does nothing.
//
// By hand, not with Sentry's SDK: that runs only in Node actions, and nearly all
// our errors happen in the default runtime. Convex's own Sentry integration
// sends the id of the signed-in user, so it stays off.
import { ConvexError, v } from "convex/values";
import { env, internalAction } from "./_generated/server";
import { cleanEvent, type Frame } from "./errorReports";

const TIMEOUT_MS = 3000;

/** The code positions of a stack, the oldest first, as Sentry wants them. */
function framesOf(stack = ""): Frame[] {
  const frames: Frame[] = [];
  for (const line of stack.split("\n")) {
    const at = /^\s+at (?:(.+?) \()?([^()]+):(\d+):(\d+)\)?$/.exec(line);
    if (!at) continue;
    const [, name, filename, lineno, colno] = at;
    frames.push({
      function: name,
      filename,
      lineno: Number(lineno),
      colno: Number(colno),
    });
  }
  return frames.reverse();
}

/** Where a DSN wants its events, or null if it is not one. */
function ingestUrl(dsn: string) {
  try {
    const { protocol, host, pathname, username } = new URL(dsn);
    const path = pathname.split("/");
    const project = path.pop();
    if (!username || !project) return null;
    return `${protocol}//${host}${path.join("/")}/api/${project}/envelope/?sentry_version=7&sentry_key=${username}`;
  } catch {
    return null;
  }
}

/**
 * Reports an error of the function `func`. True if Sentry took it. Never throws,
 * and leaves out a `ConvexError`, which is an expected answer to the caller.
 */
export async function reportError(
  error: unknown,
  func: string,
): Promise<boolean> {
  const dsn = env.SENTRY_DSN;
  if (!dsn || error instanceof ConvexError) return false;
  const url = ingestUrl(dsn);
  if (!url) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const known = error instanceof Error ? error : undefined;
    const eventId = crypto.randomUUID().replaceAll("-", "");
    const event = cleanEvent(
      {
        event_id: eventId,
        timestamp: Date.now() / 1000,
        level: "error",
        platform: "node",
        environment: env.SENTRY_ENVIRONMENT,
        exception: {
          values: [
            {
              type: known?.name ?? "Error",
              // Something thrown that is no error can hold anything.
              value: known?.message ?? "A value was thrown",
              stacktrace: { frames: framesOf(known?.stack) },
            },
          ],
        },
      },
      "backend",
    );
    const body = [
      { event_id: eventId, sent_at: new Date().toISOString() },
      { type: "event" },
      { ...event, tags: { ...event.tags, func } },
    ]
      .map((part) => JSON.stringify(part))
      .join("\n");
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), TIMEOUT_MS);
    });
    const response = await Promise.race([
      fetch(url, { method: "POST", body }),
      late,
    ]);
    return response?.ok ?? false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends a test error. By hand:
 * `npx convex run monitoring:testError`
 */
export const testError = internalAction({
  args: {},
  returns: v.union(v.literal("sent"), v.literal("not sent")),
  handler: async () => {
    const sent = await reportError(
      new Error("Sentry test error"),
      "monitoring:testError",
    );
    return sent ? "sent" : "not sent";
  },
});
