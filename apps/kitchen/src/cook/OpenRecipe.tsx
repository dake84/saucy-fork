import { useEffect } from "react";
import { Button, Notice } from "./Notice";
import { RecipeProblemNotice } from "./RecipeProblemNotice";
import { isUnderway, startSession, type Session } from "./session";
import { useRecipe } from "./useRecipe";

/** Loads the recipe to cook, null for the sample. Asks before it replaces a cooking. */
export function OpenRecipe({
  recipeId,
  running,
  onOpen,
  onHome,
  onSignIn,
}: {
  recipeId: string | null;
  running: Session;
  onOpen: (session: Session) => void;
  onHome: () => void;
  onSignIn: () => void;
}) {
  const { recipe, problem, retry } = useRecipe(recipeId);
  const busy = isUnderway(running);

  useEffect(() => {
    if (recipe && !busy) {
      onOpen(startSession(recipeId, recipe, running.timers));
    }
  }, [busy, onOpen, recipe, recipeId, running]);

  if (recipe && busy) {
    return (
      <Notice
        title="Still cooking."
        text={`You have not finished “${running.recipe.title}”. Opening another recipe discards your changes and notes.`}
      >
        <Button onClick={() => onOpen(running)}>Continue cooking</Button>
        <Button
          quiet
          onClick={() => onOpen(startSession(recipeId, recipe, running.timers))}
        >
          Open “{recipe.title}”
        </Button>
      </Notice>
    );
  }
  if (!problem) return <Notice title="Opening the recipe…" />;
  return (
    <RecipeProblemNotice
      problem={problem}
      onRetry={retry}
      onSignIn={onSignIn}
      onHome={onHome}
    />
  );
}
