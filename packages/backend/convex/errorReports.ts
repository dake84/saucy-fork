// What may leave the apps and the backend for Sentry. No Convex functions and no
// imports: the apps import this file too.
//
// The rule is a list of what is allowed: an event is built anew from the error
// type, a cleaned message and the code positions. Everything else the SDK may
// have added (user, request, breadcrumbs, extra, contexts) is left behind.

const MAX_MESSAGE_LENGTH = 200;
const MAX_FRAMES = 30;

/**
 * An error message without what a person may have said or written: quoted
 * text, data, values, addresses and long codes.
 */
export function cleanMessage(message: string): string {
  const lines = message.split("\n");
  // The Convex client puts the error itself on a later line.
  const uncaught = lines[0].startsWith("[CONVEX")
    ? lines.find((line) => line.trim().startsWith("Uncaught"))
    : undefined;
  const text = uncaught ? `${lines[0]} ${uncaught.trim()}` : lines[0];
  return (
    text
      .replace(/\[Request ID: \w+\] /g, "")
      // What follows these is somebody's data.
      .replace(/(\bValue:|\bObject:|with value:|\(\d{3}\):).*$/, "$1 …")
      .replace(/\{.*$/, "…")
      // An apostrophe within a word ("can't") does not open a quote.
      .replace(/"[^"]*"|`[^`]*`|(?<!\w)'.*?'(?!\w)|“[^”]*”/g, "…")
      .replace(/["`“].*$|(?<!\w)'.*$/, "…")
      .replace(/\S+@\S+/g, "…")
      .replace(/[?#]\S+/g, "")
      .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, "…")
      // Keys, tokens and ids.
      .replace(/\b(?=[\w-]*\d)[\w-]{20,}/g, "…")
      .slice(0, MAX_MESSAGE_LENGTH)
  );
}

export type Frame = {
  function?: string;
  filename?: string;
  lineno?: number;
  colno?: number;
  in_app?: boolean;
};

/** The parts of a Sentry event that are read. */
type Event = {
  event_id?: string;
  timestamp?: number;
  level?: string;
  platform?: string;
  release?: string;
  environment?: string;
  message?: string;
  sdk?: { name?: string; version?: string };
  exception?: {
    values?: {
      type?: string;
      value?: string;
      mechanism?: { type: string; handled?: boolean };
      stacktrace?: { frames?: Frame[] };
    }[];
  };
};

const cleanFrame = (frame: Frame): Frame => ({
  function: frame.function,
  // The address of the page can carry a login code in its query.
  filename: frame.filename?.replace(/[?#].*$/, ""),
  lineno: frame.lineno,
  colno: frame.colno,
  in_app: frame.in_app,
});

/** The event as it may be sent, tagged with the app it comes from. */
export function cleanEvent(event: Event, app: string) {
  const { sdk } = event;
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    level: event.level as "error" | undefined,
    platform: event.platform,
    release: event.release,
    environment: event.environment,
    message:
      event.message === undefined ? undefined : cleanMessage(event.message),
    tags: { app },
    // Without these, Sentry takes the address and browser from the request.
    sdk: {
      name: sdk?.name,
      version: sdk?.version,
      settings: {
        infer_ip: "never" as const,
        infer_user_agent: "never" as const,
      },
    },
    exception: event.exception && {
      values: event.exception.values?.map((found) => ({
        type: found.type?.slice(0, 100),
        value:
          found.value === undefined ? undefined : cleanMessage(found.value),
        mechanism: found.mechanism && {
          type: found.mechanism.type,
          handled: found.mechanism.handled,
        },
        stacktrace: found.stacktrace && {
          frames: found.stacktrace.frames?.slice(-MAX_FRAMES).map(cleanFrame),
        },
      })),
    },
  };
}
