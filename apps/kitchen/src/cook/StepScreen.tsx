import { useEffect, useRef } from "react";
import {
  markAmounts,
  markStep,
  type MarkedText,
  type Versions,
} from "./changes";
import { Close, Keyboard, Speaker, Stopwatch } from "./icons";
import { ChangeCount } from "./IngredientsScreen";
import { Amounts, StepText } from "./Marked";

export function StepHeader({
  title,
  step,
  steps,
  marked,
  changes,
  typing,
  onClose,
  onType,
}: {
  title: string;
  step: number;
  steps: number;
  /** The steps that carry a sticker. */
  marked: number[];
  changes: number;
  typing: boolean;
  onClose: () => void;
  /** Missing without AI. */
  onType?: () => void;
}) {
  return (
    <header className="on-chilli bg-chilli pt-[max(0.25rem,env(safe-area-inset-top))] pb-3 text-white short:col-span-2 short:pb-2">
      <div className="mx-auto max-w-5xl px-2">
        <div className="flex items-center gap-1">
          <button
            className="grid size-13 place-items-center"
            aria-label="Back to the ingredients"
            onClick={onClose}
          >
            <Close />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <h1 className="truncate text-xl leading-tight font-bold">
              {title}
            </h1>
            <p className="flex flex-wrap items-center justify-center gap-x-2 text-xl leading-tight font-bold text-yolk">
              Step {step + 1} of {steps}
              {changes > 0 && <ChangeCount changes={changes} />}
            </p>
          </div>
          {onType ? (
            <button
              className="grid size-13 place-items-center"
              aria-label="Type instead"
              aria-expanded={typing}
              onClick={onType}
            >
              <Keyboard className="size-8" />
            </button>
          ) : (
            <span className="size-13" />
          )}
        </div>
        <ol aria-hidden="true" className="mt-2 flex gap-1.5 px-2">
          {Array.from({ length: steps }, (_, index) => (
            <li
              key={index}
              className={`relative h-3 flex-1 rounded-[3px] border-2 ${index <= step ? "border-yolk bg-yolk" : "border-white/70"}`}
            >
              {marked.includes(index) && (
                <i className="absolute -top-2 left-1/2 size-4.5 -translate-x-1/2 -rotate-6 rounded-[3px] border-2 border-ink bg-yolk" />
              )}
            </li>
          ))}
        </ol>
      </div>
    </header>
  );
}

const sizes = [
  "text-[2.125rem] sm:text-5xl short:text-4xl",
  "text-[1.8125rem] sm:text-[2.5rem] short:text-3xl",
  "text-2xl sm:text-3xl short:text-[1.625rem]",
];

const sizeFor = (text: string, pieces: MarkedText[], compact: boolean) => {
  const wideSticker = pieces.some(
    (piece) => piece.mark !== "printed" && piece.text.length > 14,
  );
  const length = text.length > 230 ? 2 : text.length > 120 ? 1 : 0;
  const base = Math.max(length, wideSticker ? 1 : 0);
  return sizes[Math.min(2, base + (compact ? 1 : 0))];
};

export function StepScreen({
  versions,
  step,
  compact,
  crowded,
  pressing,
  backwards,
  lastAnswer,
  timerRunning,
  onRead,
  onStartTimer,
  onLastAnswer,
}: {
  versions: Versions;
  step: number;
  /** Less room, because a conversation is open. */
  compact: boolean;
  /** Timers take room as well. */
  crowded: boolean;
  pressing: boolean;
  backwards: boolean;
  lastAnswer: string;
  timerRunning: boolean;
  /** Missing without voice. */
  onRead?: () => void;
  onStartTimer: () => void;
  onLastAnswer: () => void;
}) {
  const recipe = versions.proposed ?? versions.current;
  const { text, timer } = recipe.steps[step];
  const following = recipe.steps[step + 1];
  const pieces = markStep(versions, step);
  const proposing = versions.proposed !== null;
  // On a small phone the text gives way, so the amounts stay in sight.
  const tight = compact || crowded || text.length > 80;
  const box = useRef<HTMLDivElement>(null);

  const scrolled = useRef(false);

  // The proposal has to be seen, also when the step does not fit.
  useEffect(() => {
    if (!proposing) return;
    // The conversation takes its room first.
    const timeout = setTimeout(() => {
      const sticker = box.current?.querySelector(".sticker-proposed");
      const main = sticker?.closest("main");
      if (!sticker || !main) return;
      const from = sticker.getBoundingClientRect().top;
      const top = main.getBoundingClientRect().top;
      main.scrollBy({ top: from - top - main.clientHeight / 2 });
      scrolled.current = true;
    }, 380);
    return () => clearTimeout(timeout);
  }, [proposing, step]);

  // Back to the start of the step once the conversation is over.
  useEffect(() => {
    if (compact || !scrolled.current) return;
    scrolled.current = false;
    box.current?.closest("main")?.scrollTo({ top: 0 });
  }, [compact]);

  return (
    <div
      ref={box}
      className="step-in relative mx-auto grid w-full max-w-5xl grid-cols-1 gap-5 px-4 pt-6 pb-5 low:gap-3 low:pt-5 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:items-start short:grid-cols-1"
      style={{ "--from": backwards ? "-24px" : "24px" } as React.CSSProperties}
    >
      <section className="printed relative bg-white px-4 pt-11 pb-4 low:pt-10 low:pb-3">
        <h2 className="absolute -top-4 left-4 grid h-13 min-w-13 place-items-center rounded-lg bg-ink px-3 text-4xl leading-none font-extrabold text-white">
          <span className="sr-only">Step </span>
          {step + 1}
        </h2>
        {onRead && (
          <button
            className="absolute top-0 right-0 grid size-12 place-items-center"
            aria-label="Read this step aloud"
            onClick={onRead}
          >
            <Speaker />
          </button>
        )}
        <p
          aria-live="polite"
          className={`${sizeFor(text, pieces, compact)} ${tight ? "low:text-2xl" : ""} leading-[1.2] font-bold wrap-anywhere`}
        >
          <StepText pieces={pieces} pressing={pressing} />
        </p>
        {timer && !timerRunning && (
          <button
            className="mt-4 flex min-h-13 items-center gap-2 rounded-xl border-3 border-ink px-3 text-xl font-bold"
            onClick={onStartTimer}
          >
            <Stopwatch />
            Start {timer.label} timer, {timer.minutes} min
          </button>
        )}
      </section>

      <div className="grid grid-cols-1 gap-5">
        <Amounts
          title="This step"
          tight={tight}
          cells={markAmounts(versions, step)}
          pressing={pressing}
        />
        {!compact && (
          <div className="divide-y-2 divide-ink overflow-hidden rounded-xl border-3 border-ink bg-white text-xl">
            <p className="truncate px-3.5 py-2.5">
              <b className="font-bold">Next:</b>{" "}
              {following?.text ?? "Eat, then the closing talk."}
            </p>
            {lastAnswer && (
              <button
                className="block w-full truncate px-3.5 py-2.5 text-left"
                onClick={onLastAnswer}
              >
                <b className="font-bold">Sous-chef:</b> {lastAnswer}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
