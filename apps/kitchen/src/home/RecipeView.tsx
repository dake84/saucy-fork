import type { IngredientChange } from "@saucy-fork/backend/lineage";
import {
  parseSuggestion,
  type Dish,
  type Suggestion,
  type TalkLine,
} from "@saucy-fork/backend/planning";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BackButton } from "../cook/BackButton";
import { ProblemNote } from "../cook/Dock";
import { Stopwatch } from "../cook/icons";
import { Amounts } from "../cook/Marked";
import { RecipeProblemNotice } from "../cook/RecipeProblemNotice";
import type { Timer } from "../cook/session";
import { useRecipe } from "../cook/useRecipe";
import { useWakeLock } from "../cook/useWakeLock";
import type { Start } from "../route";
import { siteRecipeUrl } from "../site";
import { HttpError, post } from "../voice/api";
import { DishPhoto } from "./DishPhoto";
import { OwnPhoto } from "./OwnPhoto";
import { Box, Row, Rows, StepNumber } from "./parts";
import { timerText } from "./printedSteps";
import type { Photo } from "./usePhotos";

/** What only the cook gets to see. Null for a recipe of somebody else. */
type Details = {
  isPublic: boolean;
  talk: TalkLine[];
  /** Missing from a backend that takes no photos of dishes. */
  takesPhoto?: boolean;
  /** Both missing from a backend that knows no variants. */
  original?: { recipeId: string; title: string } | null;
  variants?: Variant[];
};
type Variant = {
  recipeId: string;
  title: string;
  /** Compared with the original. */
  changes: { ingredients: IngredientChange[]; steps: number };
};

/** The whole recipe on one page. Enough to cook with, cook mode is an extra. */
export function RecipeView({
  recipeId,
  dish,
  photo,
  running,
  timers,
  onStartTimer,
  onBack,
  onOpenDish,
  adaptation,
  onOpenDraft,
  onAdapt,
  onCook,
  onCooked,
  onDeleted,
  onSignIn,
}: {
  recipeId: string;
  /** What the list knows about it, there before the recipe is. */
  dish: Dish | undefined;
  photo: Photo | undefined;
  running: Timer[];
  timers: ReactNode;
  onStartTimer: (label: string, minutes: number) => void;
  onBack: () => void;
  onOpenDish: (recipeId: string) => void;
  /** The draft of an adaptation that is not saved yet. */
  adaptation: string | undefined;
  onOpenDraft: (id: string) => void;
  onAdapt: (suggestion: Suggestion) => void;
  onCook: (start: Start) => void;
  onCooked: () => void;
  onDeleted: () => void;
  onSignIn: () => void;
}) {
  const { recipe, problem, retry, attempt } = useRecipe(recipeId);
  const [details, setDetails] = useState<Details | null>(null);
  useWakeLock(recipe !== null);

  useEffect(() => {
    const controller = new AbortController();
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
    loadDetails().catch(() => {});
    return () => controller.abort();
  }, [attempt, recipeId]);

  if (problem) {
    return (
      <RecipeProblemNotice
        problem={problem}
        onRetry={retry}
        onSignIn={onSignIn}
        onHome={onBack}
      />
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
          <DishPhoto
            photo={photo}
            alt={title ? `The finished dish: ${title}` : "The finished dish"}
            sizes="(min-width: 768px) 736px, 100vw"
            className="aspect-[4/3] w-full sm:aspect-video short:aspect-video short:h-[70dvh] short:w-auto short:justify-self-center"
          />
          {recipe && details?.takesPhoto && details.isPublic && (
            <OwnPhoto recipeId={recipeId} onSignIn={onSignIn} />
          )}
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
              {details?.variants && (
                <Adapt
                  recipeId={recipeId}
                  onContinue={
                    adaptation ? () => onOpenDraft(adaptation) : undefined
                  }
                  onAdapt={onAdapt}
                  onSignIn={onSignIn}
                />
              )}
              <div className="grid grid-cols-2 gap-3 pr-1">
                <button
                  className="printed-button min-h-18 bg-white px-2 text-2xl leading-tight"
                  onClick={() => onCook("steps")}
                >
                  Step by step
                </button>
                <button
                  className="printed-button min-h-18 bg-white px-2 text-2xl leading-tight"
                  onClick={() => onCook("talk")}
                >
                  Talk
                </button>
                <button
                  className="printed-button col-span-2 min-h-18 bg-ink px-2 text-2xl leading-tight text-white"
                  onClick={onCooked}
                >
                  Cooked it
                </button>
              </div>
              <p className="-mt-2 text-lg leading-snug text-soft">
                “Step by step” shows one step at a time, with the microphone
                off. “Talk” reads them to you and listens. “Cooked it” keeps
                your notes for next time.
              </p>
              {details?.variants && (
                <Family
                  original={details.original ?? null}
                  variants={details.variants}
                  onOpen={onOpenDish}
                />
              )}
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

/** Fetches the wishes for this recipe, then opens it for changes. */
function Adapt({
  recipeId,
  onContinue,
  onAdapt,
  onSignIn,
}: {
  recipeId: string;
  onContinue: (() => void) | undefined;
  onAdapt: (suggestion: Suggestion) => void;
  onSignIn: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{
    text: string;
    kind: "chat" | "login" | "reply";
  } | null>(null);
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);

  const open = async () => {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setProblem(null);
    try {
      const response = await post(
        "/adapt",
        { recipeId },
        AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]),
      );
      const suggestion = parseSuggestion(await response.json());
      if (controller.signal.aborted) return;
      if (!suggestion) throw new Error("Unusable answer");
      onAdapt(suggestion);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setBusy(false);
      const status = cause instanceof HttpError ? cause.status : 0;
      setProblem(
        status === 401 || status === 403
          ? { text: "Please sign in again.", kind: "login" }
          : status === 422
            ? { text: (cause as HttpError).message, kind: "reply" }
            : {
                text:
                  status === 429
                    ? (cause as HttpError).message
                    : status
                      ? "The sous-chef is not available right now."
                      : "No connection.",
                kind: "chat",
              },
      );
    }
  };

  return (
    <div className="grid gap-2 pr-1">
      <button
        className="printed-button min-h-18 bg-white px-2 text-2xl leading-tight"
        disabled={busy}
        onClick={onContinue ?? (() => void open())}
      >
        {busy ? "Opening…" : onContinue ? "Continue adapting" : "Adapt"}
      </button>
      <ProblemNote
        conversation={{ problem, dismissProblem: () => setProblem(null) }}
        onRetry={() => void open()}
        onSignIn={onSignIn}
      />
    </div>
  );
}

/** What a variant does differently, in one line. */
function summary({ ingredients, steps }: Variant["changes"]) {
  const changes = ingredients.map(({ kind, name, amount, was }) =>
    kind === "added"
      ? `+ ${name}`
      : kind === "removed"
        ? `no ${name}`
        : `${name} ${was} → ${amount}`,
  );
  if (steps > 0)
    changes.push(`${steps} ${steps === 1 ? "step" : "steps"} changed`);
  return changes.join(", ") || "Same ingredients and steps";
}

/** The way back to the original, and the other variants of the dish. */
function Family({
  original,
  variants,
  onOpen,
}: {
  original: { recipeId: string; title: string } | null;
  variants: Variant[];
  onOpen: (recipeId: string) => void;
}) {
  return (
    <>
      {original && (
        <Box title="A variant of">
          <Rows>
            <Row
              title={original.title}
              onClick={() => onOpen(original.recipeId)}
            />
          </Rows>
        </Box>
      )}
      {variants.length > 0 && (
        <Box title={original ? "Other variants" : "Variants"}>
          <Rows>
            {variants.map(({ recipeId, title, changes }) => (
              <Row
                key={recipeId}
                title={title}
                onClick={() => onOpen(recipeId)}
              >
                <span className="line-clamp-3 wrap-anywhere">
                  {summary(changes)}
                </span>
              </Row>
            ))}
          </Rows>
        </Box>
      )}
    </>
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
