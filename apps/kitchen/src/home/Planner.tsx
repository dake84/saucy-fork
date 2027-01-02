import type { Dish, Household } from "@saucy-fork/backend/planning";
import type { ReactNode } from "react";
import type { Session } from "../cook/session";
import type { usePlan } from "./plan";
import { StartScreen } from "./StartScreen";
import { SuggestionScreen } from "./SuggestionScreen";
import { usePlanner } from "./usePlanner";
import type { Photo } from "./usePhotos";

/**
 * The start page and the suggestion that comes out of it. They share one
 * component, so the conversation goes on from one to the other.
 */
export function Planner({
  store,
  open,
  household,
  dishes,
  photos,
  sampleListed,
  dishesFailed,
  onReloadDishes,
  underway,
  timers,
  onContinue,
  onHome,
  onOpenDish,
  onOpenDraft,
  onOpenSample,
  onOpenSettings,
  onNewRecipe,
  onSaved,
  onSignIn,
}: {
  store: ReturnType<typeof usePlan>;
  /** The suggestion on screen, or null for the start page. */
  open: string | null;
  household: Household | null;
  dishes: Dish[] | null;
  photos: Record<string, Photo>;
  sampleListed: boolean;
  dishesFailed: "login" | "connection" | null;
  onReloadDishes: () => void;
  underway: Session | null;
  timers: ReactNode;
  onContinue: () => void;
  onHome: () => void;
  onOpenDish: (recipeId: string) => void;
  onOpenDraft: (id: string) => void;
  onOpenSample: () => void;
  onOpenSettings: () => void;
  onNewRecipe: () => void;
  onSaved: (recipeId: string, then: "read" | "cook") => void;
  onSignIn: () => void;
}) {
  const draft = [...store.spot.drafts, ...store.written].find(
    ({ id }) => id === open,
  );
  const planner = usePlanner({
    household,
    dishes: dishes ?? [],
    store,
    open: draft?.id ?? null,
    onOpenDraft,
    onSaved,
  });

  if (draft) {
    return (
      <SuggestionScreen
        key={draft.id}
        planner={planner}
        draft={draft}
        timers={timers}
        onBack={draft.of ? () => onOpenDish(draft.of!) : onHome}
        onSignIn={onSignIn}
      />
    );
  }
  return (
    <StartScreen
      planner={planner}
      store={store}
      household={household}
      dishes={dishes}
      photos={photos}
      sampleListed={sampleListed}
      dishesFailed={dishesFailed}
      onReloadDishes={onReloadDishes}
      underway={underway}
      timers={timers}
      onContinue={onContinue}
      onOpenDish={onOpenDish}
      onOpenDraft={onOpenDraft}
      onOpenSample={onOpenSample}
      onOpenSettings={onOpenSettings}
      onNewRecipe={onNewRecipe}
      onSignIn={onSignIn}
    />
  );
}
