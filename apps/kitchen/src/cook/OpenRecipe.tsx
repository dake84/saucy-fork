import { useEffect } from "react";
import { Button, Notice } from "./Notice";
import { RecipeProblemNotice } from "./RecipeProblemNotice";
import { isUnderway, startSession, useSession, type Session } from "./session";
import { useRecipe } from "./useRecipe";

/** Loads the recipe to cook, null for the sample. Asks before it replaces a cooking. */
export function OpenRecipe({
  recipeId,
  running: stored,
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
  const { recipe, problem, retry, published, language } = useRecipe(recipeId);
  // Missing for the owner, and from a backend that imports no links.
  const sourceUrl = published?.sourceUrl;
  // What another device cooks counts too.
  const { session: running } = useSession(stored, true);
  const busy = isUnderway(running);

  useEffect(() => {
    if (recipe && !busy) {
      onOpen(
        startSession(recipeId, recipe, running.timers, sourceUrl, language),
      );
    }
  }, [busy, language, onOpen, recipe, recipeId, running, sourceUrl]);

  if (recipe && busy) {
    return (
      <Notice
        title="Still cooking."
        text={`You have not finished “${running.recipe.title}”. Opening another recipe discards your changes and notes.`}
      >
        <Button onClick={() => onOpen(running)}>Continue cooking</Button>
        <Button
          quiet
          onClick={() =>
            onOpen(
              startSession(
                recipeId,
                recipe,
                running.timers,
                sourceUrl,
                language,
              ),
            )
          }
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
