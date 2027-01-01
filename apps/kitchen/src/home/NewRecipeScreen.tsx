import {
  IMPORT_LENGTH,
  SAID_LENGTH,
  askForText,
  sharedPostLink,
  type Diet,
  type ImportAnswer,
  type RecipeChoice,
  type Suggestion,
  type SuggestRequest,
} from "@saucy-fork/backend/planning";
import { languageExtra } from "@saucy-fork/backend/speech";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAccount } from "../account";
import { useViewerSpeech } from "../useViewerSpeech";
import { BackButton } from "../cook/BackButton";
import { ProblemNote } from "../cook/Dock";
import { householdExtra } from "../here";
import { HttpError, post } from "../voice/api";
import { Box, Row, Rows, Waiting } from "./parts";
import { problemOf, TIMEOUT_MS, type Problem } from "./usePlanner";

/**
 * The address, if the text is nothing but a link, or but what the share button
 * of TikTok or Instagram gives.
 */
function linkIn(text: string): string | null {
  const shared = sharedPostLink(text);
  if (shared) return shared;
  const word = text.trim();
  if (!/^(https?:\/\/|www\.)\S+$/i.test(word)) return null;
  return /^www\./i.test(word) ? `https://${word}` : word;
}

/** Whether links can be read here, or null when asking failed. */
async function canReadLinks(signal: AbortSignal): Promise<boolean | null> {
  try {
    const response = await post("/links", {}, signal);
    return (
      ((await response.json()) as { available?: boolean }).available === true
    );
  } catch (cause) {
    return cause instanceof HttpError && cause.status === 404 ? false : null;
  }
}

/**
 * A recipe out of an idea, a pasted text, an old chat or a link. What is typed
 * stays in this component: it is stored neither on the phone nor in the
 * cookbook, except a link, which is kept as the source.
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
  const speech = useViewerSpeech();
  const [text, setText] = useState("");
  const [choices, setChoices] = useState<RecipeChoice[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const request = useRef<AbortController>(null);
  const last = useRef<string | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const [links, setLinks] = useState(false);
  /** A link sent before the answer waits for it. */
  const probe = useRef<Promise<boolean | null>>(null);
  const [reading, setReading] = useState(false);
  /** A post without a recipe: its text is asked for instead. */
  const [wantsText, setWantsText] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    probe.current = canReadLinks(
      AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
    );
    void probe.current.then((known) => setLinks(known === true));
    return () => controller.abort();
  }, []);

  const tooLong = text.length > IMPORT_LENGTH;

  async function write(pick: string | null) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    last.current = pick;
    setBusy(true);
    setProblem(null);
    setReading(false);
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
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(TIMEOUT_MS),
      ]);
      const link = linkIn(text);
      // Without the way for links, a link is text like any other.
      let readable = link ? await probe.current : false;
      if (readable === null) {
        // A backend from before has no /links, which looks like no connection.
        // It answers this one, so a failure here is the connection or login.
        await post("/access", undefined, signal);
        readable = (await canReadLinks(signal)) ?? false;
        probe.current = Promise.resolve(readable);
        setLinks(readable);
      }
      const url = readable ? link : null;
      setReading(url !== null);
      const response = await post(
        url ? "/import-link" : "/suggest",
        {
          ...(url ? { url, diet } : body),
          ...languageExtra(speech),
          ...householdExtra(role),
        },
        signal,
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
      const asked = url ? askForText(text, url, choices.length) : null;
      if (asked) {
        setText(asked.text);
        setWantsText(true);
        field.current?.focus();
        setProblem({ kind: "reply", text: asked.notice });
      } else if (choices.length === 0) {
        setProblem({
          kind: "reply",
          text: `No recipe found ${url ? "on this page" : "in this text"}.`,
        });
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
            ref={field}
            className="field block w-full resize-y py-3 leading-snug"
            rows={7}
            value={text}
            readOnly={busy}
            aria-label={
              links
                ? "An idea, a recipe, an old chat or a link"
                : "An idea, a recipe or an old chat"
            }
            placeholder={
              wantsText
                ? "Paste the ingredients and how to make it."
                : links
                  ? "Something spicy with chickpeas. Or paste a recipe, an old chat or a link."
                  : "Something spicy with chickpeas. Or paste a recipe or an old chat."
            }
            onChange={(event) => {
              setText(event.target.value);
              setWantsText(false);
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
              {reading ? "Reading the page" : "Writing a recipe"}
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
          {links &&
            " A link is written anew and kept as the source. The page's photos are not used."}
        </p>
      </div>
    </main>
  );
}
