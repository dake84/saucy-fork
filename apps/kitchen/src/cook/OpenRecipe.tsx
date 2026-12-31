import { parseRecipe, type CookRecipe } from "@saucy-fork/backend/cooking";
import { sampleRecipe } from "@saucy-fork/backend/sampleRecipe";
import { useEffect, useState } from "react";
import { Button, Notice } from "./Notice";
import { HttpError, post } from "../voice/api";
import { isUnderway, startSession, type Session } from "./session";

type Problem = "missing" | "login" | "connection";

const problems: Record<Problem, { title: string; text: string }> = {
  missing: {
    title: "Recipe not found.",
    text: "It may have been deleted, or it is not public.",
  },
  login: {
    title: "Please sign in.",
    text: "Sign in again to open the recipe.",
  },
  connection: {
    title: "No connection.",
    text: "The recipe could not be opened.",
  },
};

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
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [recipe, setRecipe] = useState<CookRecipe | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const loaded =
          recipeId === null
            ? sampleRecipe
            : parseRecipe(
                await (
                  await post(
                    "/recipe",
                    { recipeId },
                    AbortSignal.any([
                      controller.signal,
                      AbortSignal.timeout(20_000),
                    ]),
                  )
                ).json(),
              );
        if (controller.signal.aborted) return;
        if (!loaded) setProblem("missing");
        else if (isUnderway(running)) setRecipe(loaded);
        else onOpen(startSession(recipeId, loaded, running.timers));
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
  }, [attempt, onOpen, recipeId, running]);

  if (recipe) {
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
    <Notice {...problems[problem]}>
      {problem === "login" && <Button onClick={onSignIn}>Sign in</Button>}
      {problem === "connection" && (
        <Button
          onClick={() => {
            setProblem(null);
            setAttempt(attempt + 1);
          }}
        >
          Try again
        </Button>
      )}
      <Button quiet={problem !== "missing"} onClick={onHome}>
        All dishes
      </Button>
    </Notice>
  );
}
