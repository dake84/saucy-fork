import type { Suggestion } from "@saucy-fork/backend/planning";
import type { ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAccount } from "../account";
import { BackButton } from "../cook/BackButton";
import { markAmounts } from "../cook/changes";
import {
  BottomBar,
  ExchangePanel,
  ProblemNote,
  TypeInstead,
} from "../cook/Dock";
import { Keyboard, Stopwatch } from "../cook/icons";
import { ChangeCount } from "../cook/IngredientsScreen";
import { Amounts, StepText } from "../cook/Marked";
import { Scrollable } from "../cook/Scrollable";
import { useVoiceLeft } from "../voice/allowance";
import { Path } from "./Path";
import type { Draft } from "./plan";
import { printSteps, timerText } from "./printedSteps";
import { Box, StepNumber } from "./parts";
import { SourceLink } from "./SourceLink";
import { othersOf, pathOf } from "./tree";
import type { Planner } from "./usePlanner";

const cellsOf = (first: Suggestion, now: Suggestion) =>
  markAmounts({ original: first.recipe, current: now.recipe, proposed: null });

const stepsOf = (first: Suggestion, now: Suggestion) =>
  printSteps(first.recipe.steps, now.recipe.steps);

/** Where the first thing stands that was not there before, or -1. */
function freshIndex(before: unknown[], now: unknown[]): number {
  const known = new Set(before.map((entry) => JSON.stringify(entry)));
  return now.findIndex((entry) => !known.has(JSON.stringify(entry)));
}

/** A new recipe as printed, with the cook's wishes stuck onto it. */
export function SuggestionScreen({
  planner,
  draft,
  timers,
  onBack,
  onSignIn,
}: {
  planner: Planner;
  draft: Draft;
  timers: ReactNode;
  onBack: () => void;
  onSignIn: () => void;
}) {
  const { task, pressing, conversation } = planner;
  const { role } = useAccount();
  const listening = conversation.microphone === "listening";
  const voiceLeft = useVoiceLeft(listening);
  const { id, versions } = draft;
  const adapting = draft.of !== undefined;
  // Who adapts has a wish, so the field is there, without raising a keyboard.
  const [typing, setTyping] = useState(adapting);
  const [asked, setAsked] = useState(false);
  const path = useMemo(() => pathOf(versions), [versions]);
  const changes = useMemo(
    () => path.slice(1).map(({ value }) => value),
    [path],
  );
  const first = path[0].value.result;
  const { result: latest, recipeId } = path[path.length - 1].value;
  const { recipe, minutes } = latest;
  const retitled = recipe.title !== first.recipe.title;
  const sticker = `sticker ${pressing ? "sticker-applied" : ""}`;
  const saving = task?.name === "save";
  const unchanged = adapting && changes.length === 0;

  // A sticker nobody sees is no answer, so the page moves to what changed.
  const amounts = useRef<HTMLDivElement>(null);
  const steps = useRef<HTMLDivElement>(null);
  const time = useRef<HTMLParagraphElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  const seen = useRef(changes.length);
  useEffect(() => {
    const more = changes.length > seen.current;
    seen.current = changes.length;
    chips.current?.scrollTo({ left: 0 });
    if (!more) return;
    const now = changes[changes.length - 1].result;
    const before = changes[changes.length - 2]?.result ?? first;
    const cell = freshIndex(cellsOf(first, before), cellsOf(first, now));
    const step = freshIndex(stepsOf(first, before), stepsOf(first, now));
    const target =
      cell >= 0
        ? amounts.current?.querySelectorAll("li")[cell]
        : now.minutes !== before.minutes
          ? time.current
          : steps.current?.querySelectorAll("li")[step];
    const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth";
    if (target) target.scrollIntoView({ block: "center", behavior });
    else amounts.current?.closest("main")?.scrollTo({ top: 0, behavior });
  }, [changes, first]);

  const wish = (text: string) => planner.refine(id, text, false);
  const named = ({ id, value }: (typeof path)[number]) => ({
    id,
    label: value.wish || (adapting ? "Original" : "First version"),
  });

  return (
    <div className="grid h-dvh grid-cols-1 grid-rows-[minmax(0,1fr)_auto] overflow-hidden short:grid-cols-[minmax(0,1fr)_21rem] short:grid-rows-1">
      <div className="relative min-h-0">
        <Scrollable
          as="main"
          className="h-full overflow-x-hidden overflow-y-auto"
          room="h-[calc(100%-1rem)]! short:h-full!"
          button="-bottom-4 left-1/2 h-8 w-16 -translate-x-1/2 short:right-0 short:bottom-2 short:left-auto short:h-14 short:w-8 short:translate-x-1/2"
        >
          <header className="on-chilli bg-chilli pt-[max(0.75rem,env(safe-area-inset-top))] pb-16 text-white">
            <div className="mx-auto max-w-3xl px-4">
              <BackButton onClick={onBack}>
                {adapting ? "Back to the dish" : "All dishes"}
              </BackButton>
              {retitled && (
                <del className="mt-2 block text-2xl leading-tight font-bold decoration-2">
                  {first.recipe.title}
                </del>
              )}
              <h1 className="mt-2 text-5xl leading-[1.02] font-extrabold text-balance wrap-anywhere sm:text-7xl short:text-5xl">
                {retitled ? (
                  <ins className={`${sticker} sticker-long text-ink`}>
                    {recipe.title}
                  </ins>
                ) : (
                  recipe.title
                )}
              </h1>
              <p
                ref={time}
                className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-2xl font-bold"
              >
                <span>
                  Serves{" "}
                  <Changed
                    was={first.recipe.servings}
                    now={recipe.servings}
                    sticker={sticker}
                  />
                </span>
                <span>
                  About{" "}
                  <Changed
                    was={first.minutes}
                    now={minutes}
                    sticker={sticker}
                  />{" "}
                  min
                </span>
                {changes.length > 0 && <ChangeCount changes={changes.length} />}
              </p>
              <div className="mt-3 empty:hidden">
                <Path
                  onChilli
                  steps={path.map(named)}
                  others={othersOf(versions).map(named)}
                  onGo={(version) => planner.showVersion(id, version)}
                />
              </div>
            </div>
          </header>
          <div className="mx-auto -mt-10 grid w-full max-w-3xl grid-cols-1 gap-6 px-4 pb-6">
            <div ref={amounts}>
              <Amounts
                title="Ingredients"
                pressing={pressing}
                cells={cellsOf(first, latest)}
              />
            </div>
            <div ref={steps}>
              <Box title="Steps" className="p-4">
                <ol className="grid gap-4">
                  {stepsOf(first, latest).map((printed, at) =>
                    printed.kind === "removed" ? (
                      <li key={at} className="flex gap-3 leading-[1.4]">
                        <span className="min-w-8" />
                        <p className="min-w-0 flex-1 wrap-anywhere">
                          <del className="struck">{printed.text}</del>{" "}
                          <span className={`${sticker} font-bold`}>
                            taken out
                          </span>
                        </p>
                      </li>
                    ) : (
                      <li key={at} className="flex gap-3 leading-[1.4]">
                        <StepNumber>{printed.index + 1}</StepNumber>
                        <div className="min-w-0 flex-1 wrap-anywhere">
                          <p>
                            {printed.added && (
                              <span className={`${sticker} mr-2 font-bold`}>
                                new
                              </span>
                            )}
                            <StepText
                              pieces={printed.pieces}
                              pressing={pressing}
                            />
                          </p>
                          {(printed.step.timer || printed.timerWas) && (
                            <p className="mt-1 flex flex-wrap items-center gap-2 font-bold">
                              <Stopwatch className="size-6" />
                              {printed.timerWas && (
                                <del className="struck">{printed.timerWas}</del>
                              )}
                              {printed.step.timer &&
                                (printed.timerWas === null ? (
                                  timerText(printed.step.timer)
                                ) : (
                                  <ins className={sticker}>
                                    {timerText(printed.step.timer)}
                                  </ins>
                                ))}
                            </p>
                          )}
                        </div>
                      </li>
                    ),
                  )}
                </ol>
              </Box>
            </div>
            <SourceLink url={latest.sourceUrl} />
          </div>
        </Scrollable>
      </div>

      <footer className="relative border-t-3 border-ink bg-ground pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] short:overflow-y-auto short:border-t-0 short:border-l-3">
        <div className="mx-auto grid max-w-3xl grid-cols-1 gap-3 px-4">
          {timers}
          <ProblemNote
            conversation={planner}
            onRetry={planner.retry}
            onSignIn={onSignIn}
          />
          <div className="-mb-3">
            <ExchangePanel
              conversation={{
                exchange: planner.exchange,
                heard: conversation.heard,
                thinking: task?.name === "refine",
              }}
              open={planner.exchange !== null || conversation.heard !== ""}
            />
          </div>
          {typing && (
            <TypeInstead
              onSend={wish}
              autoFocus={asked}
              placeholder={adapting ? "What to change?" : undefined}
            />
          )}
          <div
            ref={chips}
            className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pr-5 pb-1 [scrollbar-width:none] short:mx-0 short:flex-wrap short:px-0"
          >
            <button
              className={`printed-button grid min-h-12 shrink-0 place-items-center px-3 ${typing ? "bg-ink text-white" : "bg-white"}`}
              aria-label="Type a wish"
              aria-expanded={typing}
              onClick={() => {
                setTyping(!typing);
                setAsked(true);
              }}
            >
              <Keyboard />
            </button>
            {changes.length > 0 && (
              <Wish
                disabled={saving}
                onClick={() =>
                  planner.showVersion(id, path[path.length - 2].id)
                }
              >
                Undo
              </Wish>
            )}
            {latest.ideas.map((text) => (
              <Wish
                key={text}
                disabled={task !== null}
                onClick={() => wish(text)}
              >
                {text}
              </Wish>
            ))}
          </div>
          {role === "guest" && (
            <p className="text-center text-lg leading-tight text-soft">
              {recipeId ? "Saved" : "Saving keeps it"} in this browser only.
              {voiceLeft && ` ${voiceLeft}.`}
            </p>
          )}
          <BottomBar
            invite
            conversation={conversation}
            left={{
              label: saving
                ? "Saving"
                : recipeId
                  ? "Open"
                  : adapting
                    ? "Save as variant"
                    : "Save",
              run:
                task || unchanged ? undefined : () => planner.save(id, "read"),
            }}
            right={{
              label: recipeId ? "Cook mode" : "Save and cook",
              run:
                task || unchanged ? undefined : () => planner.save(id, "cook"),
            }}
          />
        </div>
      </footer>
    </div>
  );
}

function Changed({
  was,
  now,
  sticker,
}: {
  was: number;
  now: number;
  sticker: string;
}) {
  if (was === now) return now;
  return (
    <>
      <del className="decoration-2">{was}</del>{" "}
      <ins className={`${sticker} text-ink`}>{now}</ins>
    </>
  );
}

function Wish({
  disabled,
  onClick,
  children,
}: {
  disabled: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      className="printed-button min-h-12 shrink-0 bg-white px-3 text-lg whitespace-nowrap"
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
