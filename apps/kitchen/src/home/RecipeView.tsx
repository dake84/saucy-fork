import { parseRecipe, type CookRecipe } from "@saucy-fork/backend/cooking";
import type { Dish, TalkLine } from "@saucy-fork/backend/planning";
import { useEffect, useState, type ReactNode } from "react";
import { BackButton } from "../cook/BackButton";
import { Stopwatch } from "../cook/icons";
import { Amounts } from "../cook/Marked";
import { Button, Notice } from "../cook/Notice";
import type { Timer } from "../cook/session";
import { useWakeLock } from "../cook/useWakeLock";
import { siteRecipeUrl } from "../site";
import { HttpError, post } from "../voice/api";
import { Box, StepNumber } from "./parts";
import { timerText } from "./printedSteps";

/** What only the cook gets to see. Null for a recipe of somebody else. */
type Details = { isPublic: boolean; talk: TalkLine[] };

const problems = {
  missing: { title: "Not there any more." },
  login: { title: "Please sign in again." },
  connection: {
    title: "No connection.",
    text: "The recipe could not be opened.",
  },
};

/** The whole recipe on one page. Enough to cook with, cook mode is an extra. */
export function RecipeView({
  recipeId,
  dish,
  running,
  timers,
  onStartTimer,
  onBack,
  onCookMode,
  onCooked,
  onDeleted,
  onSignIn,
}: {
  recipeId: string;
  /** What the list knows about it, there before the recipe is. */
  dish: Dish | undefined;
  running: Timer[];
  timers: ReactNode;
  onStartTimer: (label: string, minutes: number) => void;
  onBack: () => void;
  onCookMode: () => void;
  onCooked: () => void;
  onDeleted: () => void;
  onSignIn: () => void;
}) {
  const [recipe, setRecipe] = useState<CookRecipe | null>(null);
  const [details, setDetails] = useState<Details | null>(null);
  const [problem, setProblem] = useState<keyof typeof problems | null>(null);
  const [attempt, setAttempt] = useState(0);
  useWakeLock(recipe !== null);

  useEffect(() => {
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
    // Without it the recipe is still complete, so a failure stays quiet.
    const loadDetails = async () => {
      const response = await post(
        "/details",
        { recipeId },
        AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
      );
      const loaded = (await response.json()) as Details | null;
      if (!controller.signal.aborted) setDetails(loaded);
    };
    void load();
    loadDetails().catch(() => {});
    return () => controller.abort();
  }, [attempt, recipeId]);

  if (problem) {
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
        <Button quiet={problem !== "missing"} onClick={onBack}>
          All dishes
        </Button>
      </Notice>
    );
  }

  const title = recipe?.title ?? dish?.title;
  const servings = recipe?.servings ?? dish?.servings;
  return (
    <div className="flex min-h-dvh flex-col">
      <main className="flex-1 pb-8">
        <header className="on-chilli bg-chilli pt-[max(0.75rem,env(safe-area-inset-top))] pb-16 text-white">
          <div className="mx-auto max-w-3xl px-4">
            <BackButton onClick={onBack}>All dishes</BackButton>
            <h1 className="mt-2 text-5xl leading-[1.02] font-extrabold text-balance wrap-anywhere sm:text-7xl short:text-5xl">
              {title ?? "Recipe"}
            </h1>
            {servings !== undefined && (
              <p className="mt-4 text-2xl font-bold">
                Serves {servings}
                {dish?.minutes && `, about ${dish.minutes} min`}
              </p>
            )}
          </div>
        </header>
        <div className="mx-auto -mt-10 grid w-full max-w-3xl grid-cols-1 gap-6 px-4">
          {dish && dish.notes.length > 0 && (
            <Box title="Your notes from last time" className="p-4 font-bold">
              <ul className="grid gap-2">
                {dish.notes.map((note, index) => (
                  <li key={index} className="wrap-anywhere">
                    {note}
                  </li>
                ))}
              </ul>
            </Box>
          )}
          {!recipe && (
            <Box title="Ingredients" className="p-4">
              <p role="status" className="text-soft">
                Opening the recipe…
              </p>
            </Box>
          )}
          {recipe && (
            <>
              <Amounts
                title="Ingredients"
                cells={recipe.ingredients.map(({ name, amount }) => ({
                  name,
                  amount,
                  struck: "",
                  added: false,
                  removed: false,
                  mark: "printed",
                }))}
              />
              <Box title="Steps" className="p-4">
                <ol className="grid gap-5">
                  {recipe.steps.map(({ text, timer }, index) => (
                    <li key={index} className="flex gap-3 leading-[1.4]">
                      <StepNumber>{index + 1}</StepNumber>
                      <div className="min-w-0 flex-1">
                        <p className="text-2xl leading-snug wrap-anywhere">
                          {text}
                        </p>
                        {timer && (
                          <button
                            className="mt-2 flex min-h-13 items-center gap-2 rounded-xl border-3 border-ink px-3 py-2 text-left leading-tight font-bold disabled:border-soft disabled:text-soft"
                            disabled={running.some(
                              ({ label }) => label === timer.label,
                            )}
                            onClick={() =>
                              onStartTimer(timer.label, timer.minutes)
                            }
                          >
                            <Stopwatch className="size-6" />
                            Start timer: {timerText(timer)}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </Box>
              <div className="grid grid-cols-2 gap-3 pr-1">
                <button
                  className="printed-button min-h-18 bg-white px-2 text-2xl leading-tight"
                  onClick={onCookMode}
                >
                  Cook mode
                </button>
                <button
                  className="printed-button min-h-18 bg-ink px-2 text-2xl leading-tight text-white"
                  onClick={onCooked}
                >
                  Cooked it
                </button>
              </div>
              <p className="-mt-2 text-lg leading-snug text-soft">
                Cook mode reads the steps to you, one by one. “Cooked it” keeps
                your notes for next time.
              </p>
              {details && details.talk.length > 0 && (
                <Talk lines={details.talk} />
              )}
              {details && (
                <div className="grid justify-items-start gap-1 text-lg">
                  {details.isPublic && (
                    <a
                      href={siteRecipeUrl(recipeId)}
                      className="flex min-h-12 items-center text-xl font-bold underline decoration-2 underline-offset-3"
                    >
                      View on the recipe site
                    </a>
                  )}
                  <Delete recipeId={recipeId} onDeleted={onDeleted} />
                </div>
              )}
            </>
          )}
        </div>
      </main>
      {timers && (
        // One pixel lower, or rounding leaves a gap on some screens.
        <footer className="sticky -bottom-px border-t-3 border-ink bg-ground pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-3xl px-4">{timers}</div>
        </footer>
      )}
    </div>
  );
}

/** How the recipe came about, folded away. */
function Talk({ lines }: { lines: TalkLine[] }) {
  return (
    <details className="rounded-xl border-3 border-ink bg-white text-xl leading-snug">
      <summary className="min-h-14 cursor-pointer px-4 py-3 font-bold">
        How it came about. Only you see this.
      </summary>
      <ul className="grid gap-2 border-t-2 border-ink p-4">
        {lines.map(({ role, text }, index) => (
          <li
            key={index}
            className={`wrap-anywhere ${role === "user" ? "font-bold" : ""}`}
          >
            <span className="sr-only">
              {role === "user" ? "You: " : "Sous-chef: "}
            </span>
            {text}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Delete({
  recipeId,
  onDeleted,
}: {
  recipeId: string;
  onDeleted: () => void;
}) {
  const [state, setState] = useState<
    "closed" | "asking" | "deleting" | "failed"
  >("closed");
  const link = "min-h-12 underline decoration-2 underline-offset-3";
  if (state === "closed") {
    return (
      <button
        className={`${link} text-soft`}
        onClick={() => setState("asking")}
      >
        Delete this recipe
      </button>
    );
  }
  const remove = async () => {
    setState("deleting");
    try {
      await post("/delete", { recipeId }, AbortSignal.timeout(20_000));
      onDeleted();
    } catch (cause) {
      // Deleted already, for example in another tab.
      if (cause instanceof HttpError && cause.status === 404) onDeleted();
      else setState("failed");
    }
  };
  return (
    <div role="alert">
      <p>
        {state === "failed"
          ? "Not deleted. Check the connection and try again."
          : "Delete it for good? Your notes, what was said and its ratings and comments go too. Other versions stay."}
      </p>
      <p className="flex gap-6 font-bold">
        <button
          className={`${link} text-chilli`}
          disabled={state === "deleting"}
          onClick={() => void remove()}
        >
          {state === "deleting" ? "Deleting" : "Delete"}
        </button>
        <button className={link} onClick={() => setState("closed")}>
          Keep it
        </button>
      </p>
    </div>
  );
}
