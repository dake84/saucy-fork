import { parseRecipe, type CookRecipe } from "@saucy-fork/backend/cooking";
import { useEffect, useState, type ReactNode } from "react";
import { HttpError, post } from "../voice/api";
import { isUnderway, startSession, type Session } from "./session";

type Problem = "missing" | "passcode" | "connection";

const problems: Record<Problem, { title: string; text: string }> = {
  missing: {
    title: "Recipe not found.",
    text: "It may have been deleted, or it is not public.",
  },
  passcode: {
    title: "Wrong passcode.",
    text: "Enter it again to open the recipe.",
  },
  connection: {
    title: "No connection.",
    text: "The recipe could not be opened.",
  },
};

/** Loads the recipe from the link. Asks before it replaces a cooking. */
export function OpenRecipe({
  passcode,
  recipeId,
  running,
  onOpen,
  onNewPasscode,
}: {
  passcode: string;
  recipeId: string;
  running: Session;
  onOpen: (session: Session) => void;
  onNewPasscode: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [recipe, setRecipe] = useState<CookRecipe | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await post(
          "/recipe",
          passcode,
          { recipeId },
          AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
        );
        const loaded = parseRecipe(await response.json());
        if (controller.signal.aborted) return;
        if (!loaded) setProblem("missing");
        else if (isUnderway(running)) setRecipe(loaded);
        else onOpen(startSession(recipeId, loaded, running.timers));
      } catch (cause) {
        if (controller.signal.aborted) return;
        const status = cause instanceof HttpError ? cause.status : 0;
        setProblem(
          status === 401
            ? "passcode"
            : status === 400 || status === 404
              ? "missing"
              : "connection",
        );
      }
    };
    void load();
    return () => controller.abort();
  }, [attempt, onOpen, passcode, recipeId, running]);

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
      {problem === "passcode" && (
        <Button onClick={onNewPasscode}>Enter passcode</Button>
      )}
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
      <Button quiet={problem !== "missing"} onClick={() => onOpen(running)}>
        Open “{running.recipe.title}”
      </Button>
    </Notice>
  );
}

function Notice({
  title,
  text,
  children,
}: {
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <main
      role="status"
      className="on-chilli grid min-h-dvh content-center bg-chilli px-6 py-12 text-white"
    >
      <div className="mx-auto grid w-full max-w-3xl gap-4">
        <h1 className="text-6xl leading-none font-extrabold text-balance">
          {title}
        </h1>
        {text && (
          <p className="text-2xl leading-snug font-bold wrap-anywhere">
            {text}
          </p>
        )}
        <div className="mt-4 grid max-w-lg gap-4 pr-1">{children}</div>
      </div>
    </main>
  );
}

function Button({
  quiet = false,
  onClick,
  children,
}: {
  quiet?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      className={`printed-button min-h-16 w-full px-4 py-2 text-2xl leading-tight wrap-anywhere ${
        quiet ? "bg-white text-ink" : "bg-ink text-white"
      }`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
