import { api } from "@saucy-fork/backend/api";
import { parseRecipe, type CookRecipe } from "@saucy-fork/backend/cooking";
import { sampleRecipe } from "@saucy-fork/backend/sampleRecipe";
import { useQueries } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useMemo, useState } from "react";
import { useAccount } from "../account";
import { useViewerSpeech } from "../useViewerSpeech";
import { isHere, useHere } from "../here";
import { HttpError, post } from "../voice/api";

export type RecipeProblem = "missing" | "login" | "connection";
type Published = NonNullable<FunctionReturnType<typeof api.site.recipe>>;

/**
 * Loads the recipe of an id, null for the sample. The owner gets their own
 * ones, drafts too. Everyone else gets what is published, which `published`
 * holds with its variants, and what their browser keeps. Who reads English
 * gets the translation where there is one.
 */
export function useRecipe(recipeId: string | null) {
  const { role } = useAccount();
  const here = useHere();
  const local = recipeId !== null && isHere(recipeId);
  const owns = role === "owner";
  const saved = local
    ? here.recipes.find(({ id }) => id === recipeId)
    : undefined;
  const kept = saved?.recipe;
  const english = useViewerSpeech() === "english";

  const asked = !owns && !local ? recipeId : null;
  const queries = useMemo(
    (): Parameters<typeof useQueries>[0] =>
      asked === null
        ? {}
        : {
            found: {
              query: api.site.recipe,
              args: { recipeId: asked, ...(english && { lang: "en" }) },
            },
          },
    [asked, english],
  );
  const found = useQueries(queries).found as
    Published | Error | null | undefined;
  const published = found && !(found instanceof Error) ? found : null;
  const shown = useMemo(() => published && parseRecipe(published), [published]);

  const [recipe, setRecipe] = useState<CookRecipe | null>(null);
  const [problem, setProblem] = useState<RecipeProblem | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (recipeId === null || !owns || local) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await post(
          "/recipe",
          { recipeId },
          AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
        );
        const loaded = parseRecipe(await response.json());
        if (controller.signal.aborted) return;
        if (loaded) setRecipe(loaded);
        else setProblem("missing");
      } catch (cause) {
        if (controller.signal.aborted) return;
        const status = cause instanceof HttpError ? cause.status : 0;
        setProblem(
          status === 401 || status === 403
            ? "login"
            : status === 400 || status === 404
              ? "missing"
              : "connection",
        );
      }
    };
    void load();
    return () => controller.abort();
  }, [attempt, local, owns, recipeId]);

  const retry = () => {
    setProblem(null);
    setAttempt((last) => last + 1);
  };
  const result = {
    recipe:
      recipeId === null
        ? sampleRecipe
        : local
          ? (kept ?? null)
          : owns
            ? recipe
            : (shown ?? null),
    problem:
      local && !kept
        ? ("missing" as const)
        : asked !== null && found === null
          ? ("missing" as const)
          : asked !== null && found instanceof Error
            ? ("connection" as const)
            : problem,
  };
  /** Of the recipe as shown, where it is known. */
  const language = local ? saved?.language : published?.language;
  // `attempt` lets what is loaded next to the recipe be tried again with it.
  return { ...result, language, published, retry, attempt };
}
