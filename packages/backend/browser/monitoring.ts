// Sentry in both apps. Outside convex/, so that a deployment does not bundle it.
import * as Sentry from "@sentry/react";
import { cleanEvent } from "../convex/errorReports";

/**
 * Reports errors to Sentry, if the build has a DSN. Returns what `createRoot`
 * needs to report the errors that an error boundary catches.
 */
export function startMonitoring(app: "site" | "kitchen") {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (!dsn) return {};
  Sentry.init({
    dsn,
    environment: import.meta.env.VITE_SENTRY_ENVIRONMENT as string | undefined,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      genAI: { inputs: false, outputs: false },
      stackFrameVariables: false,
      frameContextLines: 0,
    },
    maxBreadcrumbs: 0,
    sendClientReports: false,
    beforeSend: (event) => cleanEvent(event, app),
    // Nothing that records clicks, requests, the console or sessions.
    defaultIntegrations: false,
    integrations: [
      Sentry.eventFiltersIntegration(),
      Sentry.browserApiErrorsIntegration(),
      Sentry.globalHandlersIntegration(),
      Sentry.linkedErrorsIntegration(),
      Sentry.dedupeIntegration(),
    ],
  });
  // To check by hand that errors arrive: open the app with ?sentry-test.
  if (new URLSearchParams(location.search).has("sentry-test")) {
    setTimeout(() => {
      throw new Error("Sentry test error");
    });
  }
  return {
    onCaughtError: (error: unknown) => {
      console.error(error);
      Sentry.captureException(error);
    },
  };
}
