import { api } from "@saucy-fork/backend/api";
import type { Dish } from "@saucy-fork/backend/planning";
import { useQueries } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAccount } from "../account";
import { useViewerSpeech } from "../useViewerSpeech";
import { isHere } from "../here";
import { isUnderway } from "../cook/session";
import { HttpError, post } from "../voice/api";
import type { Route } from "../route";
import { Planner } from "./Planner";
import { NewRecipeScreen } from "./NewRecipeScreen";
import { dietOf, portionsOf, usePlan } from "./plan";
import { RecipeView } from "./RecipeView";
import { SettingsScreen } from "./SettingsScreen";
import { useHousehold } from "./useHousehold";
import { usePhotos } from "./usePhotos";
import { useStove } from "./useStove";
import { plant } from "./tree";
import { newId } from "../id";

/** Everything outside cook mode: the start page, suggestions and recipes. */
export function Home({
  route,
  go,
  onSignIn,
}: {
  route: Exclude<Route, { at: "cook" }>;
  go: (route: Route, replace?: boolean) => void;
  onSignIn: () => void;
}) {
  const { role } = useAccount();
  const owns = role === "owner";
  const { published, unavailable } = usePublished(!owns);
  const stove = useStove();
  const store = usePlan();
  const household = useHousehold();
  const [own, setOwn] = useState<Dish[] | null>(null);
  const [failed, setFailed] = useState<"login" | "connection" | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await post(
        "/dishes",
        undefined,
        AbortSignal.timeout(20_000),
      );
      setOwn((await response.json()) as Dish[]);
      setFailed(null);
    } catch (cause) {
      const refused =
        cause instanceof HttpError && [401, 403].includes(cause.status);
      setFailed(refused ? "login" : "connection");
    }
  }, []);
  useEffect(() => {
    if (!owns) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the answer
    void load();
  }, [load, owns]);
  const dishes = owns ? own : published;
  const listed = dishes?.map((dish) => dish.recipeId) ?? [];
  // A variant is opened from its original and not in the list.
  const read = route.at === "read" ? route.recipeId : null;
  const photos = usePhotos(
    read && !isHere(read) && !listed.includes(read)
      ? [...listed, read]
      : listed,
  );

  // A visitor has nothing that needs the AI, so those pages are the start page.
  const ai = role !== "visitor";
  if (route.at === "settings" && ai) {
    return (
      <SettingsScreen
        household={household}
        timers={stove.timers}
        onBack={() => go({ at: "home" })}
      />
    );
  }
  if (route.at === "write" && ai) {
    const settings = household.kitchen?.settings ?? null;
    const diet = dietOf(store.spot, settings);
    return (
      <NewRecipeScreen
        diet={diet}
        portions={portionsOf(store.spot, settings)}
        timers={stove.timers}
        onSuggestion={(result) => {
          const id = newId();
          const versions = plant({ wish: "", result, recipeId: null });
          store.setWritten((written) => [
            ...written,
            // No talk: what was pasted is not kept with the recipe.
            {
              id,
              direction: "",
              versions,
              talk: [],
              createdAt: Date.now(),
              diet,
            },
          ]);
          go({ at: "new", id }, true);
        }}
        onBack={() => go({ at: "home" })}
        onSignIn={onSignIn}
      />
    );
  }
  if (route.at === "read") {
    const { recipeId } = route;
    return (
      <RecipeView
        key={recipeId}
        recipeId={recipeId}
        photo={photos[recipeId]}
        dish={dishes?.find((dish) => dish.recipeId === recipeId)}
        running={stove.session.timers}
        timers={stove.timers}
        onStartTimer={stove.startTimer}
        onBack={() => go({ at: "home" })}
        onOpenDish={(other) => go({ at: "read", recipeId: other })}
        adaptation={store.adaptationOf(recipeId)}
        onOpenDraft={(id) => go({ at: "new", id })}
        onAdapt={(result, language) =>
          go({ at: "new", id: store.adapt(recipeId, result, language) })
        }
        onCook={(start) =>
          go({ at: "cook", recipeId, cooked: false, start, tapped: true })
        }
        onCooked={() => go({ at: "cook", recipeId, cooked: true })}
        onDeleted={() => {
          store.forget(recipeId);
          if (owns) void load();
          go({ at: "home" }, true);
        }}
        onSignIn={onSignIn}
      />
    );
  }

  const { session } = stove;
  return (
    <Planner
      store={store}
      open={route.at === "new" && ai ? route.id : null}
      household={household.kitchen?.settings ?? null}
      dishes={dishes}
      photos={photos}
      dishesFailed={
        dishes !== null ? null : unavailable ? "connection" : failed
      }
      onReloadDishes={() => {
        // A failed query of the published recipes stays failed until a reload.
        if (!owns) return location.reload();
        setFailed(null);
        void load();
      }}
      underway={isUnderway(session) ? session : null}
      timers={stove.timers}
      onContinue={() =>
        go({ at: "cook", recipeId: session.recipeId, cooked: false })
      }
      onHome={() => go({ at: "home" })}
      onOpenDish={(recipeId) => go({ at: "read", recipeId })}
      onOpenDraft={(id) => go({ at: "new", id })}
      onOpenSample={() => go({ at: "cook", recipeId: null, cooked: false })}
      onOpenSettings={() => go({ at: "settings" })}
      onNewRecipe={() => go({ at: "write" })}
      onSaved={(recipeId, then) => {
        if (owns) void load();
        go(
          then === "cook"
            ? { at: "cook", recipeId, cooked: false }
            : { at: "read", recipeId },
        );
      }}
      onSignIn={onSignIn}
    />
  );
}

/** What anyone may cook, for who has no kitchen here. Null while it loads. */
function usePublished(wanted: boolean) {
  const english = useViewerSpeech() === "english";
  const queries = useMemo(
    (): Parameters<typeof useQueries>[0] =>
      wanted
        ? {
            all: {
              query: api.site.cookbook,
              args: english ? { lang: "en" } : {},
            },
          }
        : {},
    [english, wanted],
  );
  const all = useQueries(queries).all as
    FunctionReturnType<typeof api.site.cookbook> | Error | undefined;
  const published = useMemo((): Dish[] | null => {
    if (!all || all instanceof Error) return null;
    return all.map((dish) => ({
      recipeId: dish._id,
      title: dish.title,
      servings: dish.servings,
      minutes: null,
      ingredients: dish.firstIngredients,
      cookedAt: null,
      notes: [],
      timesCooked: 0,
      rating: dish.rating,
    }));
  }, [all]);
  return { published, unavailable: all instanceof Error };
}
