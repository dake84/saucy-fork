import type { Dish } from "@saucy-fork/backend/planning";
import { useCallback, useEffect, useState } from "react";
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
  const stove = useStove();
  const store = usePlan();
  const household = useHousehold();
  const [dishes, setDishes] = useState<Dish[] | null>(null);
  const [failed, setFailed] = useState<"login" | "connection" | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await post(
        "/dishes",
        undefined,
        AbortSignal.timeout(20_000),
      );
      setDishes((await response.json()) as Dish[]);
      setFailed(null);
    } catch (cause) {
      const refused =
        cause instanceof HttpError && [401, 403].includes(cause.status);
      setFailed(refused ? "login" : "connection");
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the answer
    void load();
  }, [load]);
  const listed = dishes?.map((dish) => dish.recipeId) ?? [];
  // A variant is opened from its original and not in the list.
  const read = route.at === "read" ? route.recipeId : null;
  const photos = usePhotos(
    read && !listed.includes(read) ? [...listed, read] : listed,
  );

  if (route.at === "settings") {
    return (
      <SettingsScreen
        household={household}
        timers={stove.timers}
        onBack={() => go({ at: "home" })}
      />
    );
  }
  if (route.at === "write") {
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
        onAdapt={(result) =>
          go({ at: "new", id: store.adapt(recipeId, result) })
        }
        onCook={(start) =>
          go({ at: "cook", recipeId, cooked: false, start, tapped: true })
        }
        onCooked={() => go({ at: "cook", recipeId, cooked: true })}
        onDeleted={() => {
          store.forget(recipeId);
          void load();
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
      open={route.at === "new" ? route.id : null}
      household={household.kitchen?.settings ?? null}
      dishes={dishes}
      photos={photos}
      dishesFailed={dishes === null ? failed : null}
      onReloadDishes={() => {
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
        void load();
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
