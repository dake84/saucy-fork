import { parseRecipe, type CookRecipe } from "@saucy-fork/backend/cooking";
import { sampleRecipe } from "@saucy-fork/backend/sampleRecipe";
import { useEffect, useState } from "react";
import { HttpError, post } from "../voice/api";

export type RecipeProblem = "missing" | "login" | "connection";

/** Loads the recipe of an id, null for the sample. */
export function useRecipe(recipeId: string | null) {
  const [recipe, setRecipe] = useState<CookRecipe | null>(
    recipeId === null ? sampleRecipe : null,
  );
  const [problem, setProblem] = useState<RecipeProblem | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (recipeId === null) return;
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
  }, [attempt, recipeId]);

  const retry = () => {
    setProblem(null);
    setAttempt((last) => last + 1);
  };
  // `attempt` lets what is loaded next to the recipe be tried again with it.
  return { recipe, problem, retry, attempt };
}
