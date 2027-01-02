import { api } from "@saucy-fork/backend/api";
import { parseRecipe } from "@saucy-fork/backend/cooking";
import { sampleFor } from "@saucy-fork/backend/sampleRecipe";
import { useQueries } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useMemo } from "react";
import { languageCode } from "@saucy-fork/backend/speech";
import { useAccount } from "../account";
import { useViewerSpeech } from "../useViewerSpeech";
import { isHere, useHere } from "../here";
import { useOwn } from "../useOwn";
import { post } from "../voice/api";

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
  const viewer = useViewerSpeech();
  const english = viewer === "english";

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

  const own = useOwn<{ recipe: object | null }>(
    api.owner.recipe,
    owns && !local && recipeId !== null ? { recipeId } : null,
    async (signal) => {
      const response = await post("/recipe", { recipeId }, signal);
      return { recipe: (await response.json()) as object };
    },
  );
  const mine = useMemo(
    () => own.data && parseRecipe(own.data.recipe),
    [own.data],
  );

  const result = {
    recipe:
      recipeId === null
        ? sampleFor(viewer)
        : local
          ? (kept ?? null)
          : owns
            ? (mine ?? null)
            : (shown ?? null),
    problem:
      local && !kept
        ? ("missing" as const)
        : asked !== null && found === null
          ? ("missing" as const)
          : asked !== null && found instanceof Error
            ? ("connection" as const)
            : mine === null
              ? ("missing" as const)
              : own.problem,
  };
  /** Of the recipe as shown, where it is known. */
  const language =
    recipeId === null
      ? languageCode(viewer)
      : local
        ? saved?.language
        : published?.language;
  return { ...result, language, published, retry: own.retry };
}
