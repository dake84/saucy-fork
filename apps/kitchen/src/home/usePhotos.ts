import { api } from "@saucy-fork/backend/api";
import { useQueries } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useMemo } from "react";

export type Photo = NonNullable<FunctionReturnType<typeof api.site.photo>>;

/**
 * The photos of these recipes. Live, so a photo that is still being made shows
 * up by itself. A recipe without one is missing here, and so is every recipe
 * while it loads or when the backend does not know the question yet.
 */
export function usePhotos(recipeIds: string[]): Record<string, Photo> {
  const key = recipeIds.join("\n");
  const queries = useMemo(
    () =>
      Object.fromEntries(
        (key ? key.split("\n") : []).map((recipeId) => [
          recipeId,
          { query: api.site.photo, args: { recipeId } },
        ]),
      ),
    [key],
  );
  // `useQueries` returns an error instead of throwing it, unlike `useQuery`.
  const results = useQueries(queries) as Record<
    string,
    Photo | Error | null | undefined
  >;
  const photos: Record<string, Photo> = {};
  for (const [recipeId, result] of Object.entries(results)) {
    if (result && !(result instanceof Error)) photos[recipeId] = result;
  }
  return photos;
}
