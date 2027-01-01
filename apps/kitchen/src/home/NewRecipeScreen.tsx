import {
  IMPORT_LENGTH,
  SAID_LENGTH,
  type Diet,
  type ImportAnswer,
  type RecipeChoice,
  type Suggestion,
  type SuggestRequest,
} from "@saucy-fork/backend/planning";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAccount } from "../account";
import { BackButton } from "../cook/BackButton";
import { ProblemNote } from "../cook/Dock";
import { householdExtra } from "../here";
import { post } from "../voice/api";
import { Box, Row, Rows, Waiting } from "./parts";
import { problemOf, TIMEOUT_MS, type Problem } from "./usePlanner";

/**
 * A recipe out of an idea, a pasted text or an old chat. The text stays in
 * this component: it is stored neither on the phone nor in the cookbook.
 */
export function NewRecipeScreen({
  diet,
  portions,
  timers,
  onSuggestion,
  onBack,
  onSignIn,
}: {
  diet: Diet;
  portions: number;
  timers: ReactNode;
  onSuggestion: (suggestion: Suggestion) => void;
  onBack: () => void;
  onSignIn: () => void;
}) {
  const { role } = useAccount();
  const [text, setText] = useState("");
  const [choices, setChoices] = useState<RecipeChoice[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const request = useRef<AbortController>(null);
  const last = useRef<string | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const tooLong = text.length > IMPORT_LENGTH;

  async function write(pick: string | null) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    last.current = pick;
    setBusy(true);
    setProblem(null);
    const body: SuggestRequest = {
      items: [],
      buy: [],
      said: text.slice(-SAID_LENGTH),
      diet,
      meals: "one",
      portions,
      useUp: false,
      today: new Date().toLocaleDateString("sv-SE"),
      direction: { title: "The recipe in the cook's words", note: "" },
      source: { text, pick },
    };
    try {
      const response = await post(
        "/suggest",
        { ...body, ...householdExtra(role) },
        AbortSignal.any([controller.signal, AbortSignal.timeout(TIMEOUT_MS)]),
      );
      const answer = (await response.json()) as ImportAnswer | Suggestion[];
      if (controller.signal.aborted) return;
      setBusy(false);
      // A backend from before answers with the recipes it wrote from `said`.
      const { choices, suggestion } = Array.isArray(answer)
        ? { choices: [], suggestion: answer[0] }
        : answer;
      if (suggestion) return onSuggestion(suggestion);
      setChoices(choices);
      if (choices.length === 0) {
        setProblem({ kind: "reply", text: "No recipe found in this text." });
      }
    } catch (cause) {
      if (controller.signal.aborted) return;
      setBusy(false);
      setProblem(problemOf(cause, "No connection. Your text is still here."));
    }
  }

  return (
    <main className="min-h-dvh pb-[max(2rem,env(safe-area-inset-bottom))]">
      <header className="on-chilli bg-chilli pt-[max(0.75rem,env(safe-area-inset-top))] pb-16 text-white">
        <div className="mx-auto max-w-3xl px-4">
          <BackButton onClick={onBack}>All dishes</BackButton>
          <h1 className="mt-2 text-5xl leading-[1.02] font-extrabold sm:text-7xl short:text-5xl">
            New recipe
          </h1>
        </div>
      </header>
      <div className="mx-auto -mt-9 grid w-full max-w-3xl grid-cols-1 gap-6 px-4">
        {timers}
        <form
          className="grid grid-cols-1 gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim() && !tooLong && !busy) void write(null);
          }}
        >
          <textarea
            className="field block w-full resize-y py-3 leading-snug"
            rows={7}
            value={text}
            readOnly={busy}
            aria-label="An idea, a recipe or an old chat"
            placeholder="Something spicy with chickpeas. Or paste a recipe or an old chat."
            onChange={(event) => {
              setText(event.target.value);
              setChoices([]);
              setProblem(null);
            }}
          />
          {tooLong && (
            <p role="alert" className="text-xl leading-snug font-bold">
              That is too long. Paste just the part with the recipe.
            </p>
          )}
          <button
            className="printed-button mr-1 min-h-18 bg-ink text-2xl text-white disabled:bg-white"
            disabled={!text.trim() || tooLong || busy}
          >
            Write the recipe
          </button>
          {busy && (
            <Waiting
              onCancel={() => {
                request.current?.abort();
                setBusy(false);
              }}
            >
              Writing a recipe
            </Waiting>
          )}
          <ProblemNote
            conversation={{
              problem,
              dismissProblem: () => setProblem(null),
            }}
            onRetry={() => void write(last.current)}
            onSignIn={onSignIn}
          />
        </form>
        {choices.length > 0 && (
          <Box title="Which one?">
            <Rows>
              {choices.map(({ title, note }) => (
                <Row
                  key={title}
                  title={title}
                  onClick={() => {
                    if (!busy) void write(title);
                  }}
                >
                  {note && <span>{note}</span>}
                </Row>
              ))}
            </Rows>
          </Box>
        )}
        <p className="text-lg leading-snug text-soft">
          {role === "owner"
            ? "Only the recipe is kept, not your text."
            : "Only the recipe is kept, in this browser, not your text."}
        </p>
      </div>
    </main>
  );
}
