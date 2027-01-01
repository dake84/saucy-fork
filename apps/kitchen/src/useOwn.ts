import { useConvexAuth, useQueries } from "convex/react";
import {
  getFunctionName,
  makeFunctionReference,
  type FunctionReference,
} from "convex/server";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { HttpError } from "./voice/api";

/** After this long without a live answer the route is asked instead. */
const PATIENCE_MS = 5000;
const TIMEOUT_MS = 20_000;

export type LoadProblem = "login" | "missing" | "connection";

function problemOf(cause: unknown): LoadProblem {
  const status = cause instanceof HttpError ? cause.status : 0;
  if (status === 401 || status === 403) return "login";
  return status === 400 || status === 404 ? "missing" : "connection";
}

/**
 * Something of the owner's, live from a query, so what another device saves
 * shows up by itself. Where the query cannot answer (a backend without it, no
 * sign-in, no socket), `load` asks the HTTP route once, as before.
 */
export function useOwn<Answer>(
  query: FunctionReference<
    "query",
    "public",
    Record<string, string>,
    Answer | null
  >,
  /** Null while there is nothing to ask. */
  args: Record<string, string> | null,
  load: (signal: AbortSignal) => Promise<Answer>,
) {
  const key = args && JSON.stringify(args);
  // `api.x.y` is a new object every time, its name is not.
  const name = getFunctionName(query);
  const { isLoading, isAuthenticated } = useConvexAuth();
  const queries = useMemo(
    (): Parameters<typeof useQueries>[0] =>
      isAuthenticated && key !== null
        ? {
            own: {
              query: makeFunctionReference<"query">(name),
              args: JSON.parse(key) as Record<string, string>,
            },
          }
        : {},
    [isAuthenticated, key, name],
  );
  const result = useQueries(queries).own as Answer | Error | null | undefined;
  // Null: not the owner. The route says what to do about it.
  const live = result instanceof Error || result === null ? undefined : result;

  /** The last answer, which stays while a new one is on its way. */
  const [kept, setKept] = useState<{ key: string | null; data: Answer }>();
  const [failure, setFailure] = useState<{
    key: string | null;
    problem: LoadProblem;
  }>();
  const [attempt, setAttempt] = useState(0);
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (live === undefined) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- from the subscription
    setKept({ key, data: live });
  }, [key, live]);

  const waiting = key !== null && live === undefined;
  useEffect(() => {
    if (!waiting) return;
    const timeout = setTimeout(
      () => setLate(true),
      navigator.onLine ? PATIENCE_MS : 0,
    );
    return () => clearTimeout(timeout);
  }, [waiting]);
  const fallback =
    waiting &&
    (late ||
      result instanceof Error ||
      result === null ||
      (!isLoading && !isAuthenticated));

  const ask = useEffectEvent(load);
  useEffect(() => {
    if (!fallback) return;
    const controller = new AbortController();
    ask(
      AbortSignal.any([controller.signal, AbortSignal.timeout(TIMEOUT_MS)]),
    ).then(
      (data) => {
        if (!controller.signal.aborted) setKept({ key, data });
      },
      (cause) => {
        if (controller.signal.aborted) return;
        setFailure({ key, problem: problemOf(cause) });
      },
    );
    return () => controller.abort();
  }, [attempt, fallback, key]);

  const data = kept && kept.key === key ? kept.data : undefined;
  return {
    data,
    problem:
      data === undefined && failure && failure.key === key
        ? failure.problem
        : null,
    /** After a write. The query notices it by itself, the route does not. */
    reload: () => setAttempt((last) => last + 1),
    retry: () => {
      setFailure(undefined);
      setAttempt((last) => last + 1);
    },
    /** Shows what a write answered, before the query has it. */
    set: (data: Answer) => setKept({ key, data }),
  };
}
