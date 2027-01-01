import { WISH_LENGTH } from "@saucy-fork/backend/planning";
import type { ReactNode } from "react";
import type { groupByStep } from "./changes";
import {
  Bell,
  Close,
  Microphone,
  MicrophoneOff,
  Speaker,
  Stopwatch,
  Warning,
} from "./icons";
import { Scrollable } from "./Scrollable";
import type { Timer } from "./session";
import type { Conversation } from "./useConversation";

const clock = (seconds: number) => {
  const pad = (value: number) => String(value).padStart(2, "0");
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? `${minutes}:${pad(seconds % 60)}`
    : `${Math.floor(minutes / 60)}:${pad(minutes % 60)} h`;
};

/** All timers, next to finish first. The first one is large. */
export function Timers({
  timers,
  now,
  compact,
  onStop,
}: {
  timers: Timer[];
  now: number;
  compact: boolean;
  onStop: (id: string) => void;
}) {
  if (timers.length === 0) return null;
  // Whatever rings needs a full row, and so does the next to finish if there
  // is room. The others share rows, label above time; an odd one gets its own.
  const isFirst = (timer: Timer, index: number) =>
    timer.endsAt <= now || (index === 0 && !compact);
  const shared = timers.filter((timer, index) => !isFirst(timer, index));
  const lastWide = shared.length % 2 === 1 ? timers.length - 1 : -1;
  return (
    <ul
      aria-label="Timers"
      className={`grid grid-cols-2 gap-2 overflow-y-auto pr-1 pb-1 ${compact ? "max-h-[24dvh]" : "max-h-[30dvh]"}`}
    >
      {timers.map((timer, index) => {
        const left = Math.ceil((timer.endsAt - now) / 1000);
        const done = left <= 0;
        const wide = isFirst(timer, index) || index === lastWide;
        const large = index === 0 && !compact;
        return (
          <li
            key={timer.id}
            className={`printed flex items-center gap-2 pl-3 ${wide ? "col-span-2" : ""} ${done ? "timer-ringing" : "timer-slab"}`}
          >
            {done ? <Bell /> : wide && <Stopwatch />}
            <span
              className={`flex min-w-0 flex-1 leading-none font-extrabold ${wide ? "items-baseline gap-2" : "flex-col py-1.5 sm:flex-row sm:items-baseline sm:gap-2 short:flex-col short:gap-0"} ${large ? "text-[2.75rem] low:text-2xl" : "text-2xl"}`}
            >
              <span
                className={`truncate pb-[0.15em] ${wide ? "" : "text-xl leading-none sm:text-2xl short:text-xl"}`}
              >
                {timer.label}
              </span>
              <span
                className="pb-[0.15em] whitespace-nowrap"
                role={done ? "alert" : "timer"}
              >
                {done ? "done" : clock(left)}
              </span>
            </span>
            <button
              className={`flex items-center self-stretch text-xl font-bold ${wide ? "px-3" : "px-2"} ${large ? "min-h-16 low:min-h-12" : "min-h-12"}`}
              aria-label={`Stop timer ${timer.label}`}
              onClick={() => onStop(timer.id)}
            >
              {done && wide ? "Stop" : <Close className="size-6" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The current exchange. Opens above the buttons and recedes afterwards. */
export function ExchangePanel({
  conversation,
  open,
  children,
}: {
  conversation: Pick<Conversation, "exchange" | "heard" | "thinking">;
  open: boolean;
  /** A proposed change. The cook's own words make room for it. */
  children?: ReactNode;
}) {
  const { exchange, heard, thinking } = conversation;
  const answer = heard ? "" : exchange?.answer;
  const you = heard || (children && answer ? "" : exchange?.you);
  return (
    <section
      aria-label="Conversation"
      className={`rise ${open ? "rise-open" : ""}`}
    >
      <div>
        <div className="relative mb-3 rounded-xl border-3 border-ink bg-white py-3">
          <Scrollable
            className="max-h-[33dvh] overflow-y-auto px-4 short:max-h-none"
            button="-bottom-3 left-1/2 h-6 w-16 -translate-x-1/2"
          >
            <div className="flex flex-col gap-2">
              {you && (
                <p className="line-clamp-2 shrink-0 text-xl leading-snug">
                  <b className="font-bold">You:</b> {you}
                </p>
              )}
              {!heard && (
                <p
                  aria-live="polite"
                  aria-busy={thinking}
                  className={`shrink-0 leading-tight font-bold wrap-anywhere ${children ? "text-[1.375rem] short:text-xl" : "text-[1.625rem]"}`}
                >
                  {answer ||
                    (thinking && (
                      <span
                        className="waiting inline-flex gap-1.5 py-2"
                        role="img"
                        aria-label="Thinking"
                      >
                        <i className="size-3 rounded-full bg-ink" />
                        <i className="size-3 rounded-full bg-ink" />
                        <i className="size-3 rounded-full bg-ink" />
                      </span>
                    ))}
                </p>
              )}
              {children}
            </div>
          </Scrollable>
        </div>
      </div>
    </section>
  );
}

/** What a proposed change does besides the text of the current step. */
export function Elsewhere({
  differences,
  step: current,
  onShowStep,
}: {
  differences: ReturnType<typeof groupByStep>;
  step: number;
  onShowStep: (index: number) => void;
}) {
  if (differences.length === 0) return null;
  return (
    <ul className="shrink-0 border-t-2 border-ink pt-1 text-xl leading-snug">
      {differences.map(({ step, text }) => (
        <li key={`${step} ${text}`}>
          {step === null ? (
            <span className="block py-1.5">Also: {text}</span>
          ) : step === current ? (
            // Next to the step there is room for its amounts.
            <span className="block py-1.5 md:hidden short:block">
              <b className="font-bold">This step</b>: {text}
            </span>
          ) : (
            <button
              className="line-clamp-2 w-full py-1.5 text-left wrap-anywhere"
              onClick={() => onShowStep(step)}
            >
              <b className="font-bold underline decoration-2 underline-offset-3">
                Step {step + 1}
              </b>
              : {text}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function ProblemNote({
  conversation,
  onSignIn,
  onRetry,
}: {
  conversation: {
    problem: Conversation["problem"] | { kind: "reply"; text: string } | null;
    dismissProblem: () => void;
  };
  onSignIn: () => void;
  onRetry?: () => void;
}) {
  const { problem, dismissProblem } = conversation;
  if (!problem) return null;
  const reply = problem.kind === "reply";
  return (
    <div
      role={reply ? "status" : "alert"}
      className={`flex items-center gap-3 rounded-xl border-3 bg-white py-1 pl-3 text-xl leading-snug font-bold ${reply ? "border-ink" : "border-chilli"}`}
    >
      {!reply && <Warning className="size-7 text-chilli" />}
      <p className="flex-1 py-1.5">{problem.text}</p>
      {problem.kind === "login" ? (
        <button
          type="button"
          className="min-h-12 px-3 underline decoration-2 underline-offset-3"
          onClick={onSignIn}
        >
          Sign in
        </button>
      ) : onRetry && !reply ? (
        <button
          type="button"
          className="min-h-12 px-3 underline decoration-2 underline-offset-3"
          onClick={onRetry}
        >
          Try again
        </button>
      ) : (
        <button
          type="button"
          className="grid size-12 place-items-center"
          aria-label="Dismiss"
          onClick={dismissProblem}
        >
          <Close className="size-5" />
        </button>
      )}
    </div>
  );
}

type Talk = Pick<
  Conversation,
  "microphone" | "thinking" | "speaking" | "start" | "stop" | "interrupt"
>;

export function MicrophoneButton({
  conversation,
  invite = false,
}: {
  conversation: Talk;
  /** Says "Talk" while off. In cook mode it matters more that it is off. */
  invite?: boolean;
}) {
  const { microphone, thinking, speaking, start, stop, interrupt } =
    conversation;
  const idle = {
    off: {
      label: invite ? "Talk" : "Mic off",
      action: "Turn the microphone on",
      run: start,
    },
    connecting: { label: "Connecting", action: "Cancel", run: stop },
    listening: {
      label: "Listening",
      action: "Turn the microphone off",
      run: stop,
    },
    error: { label: "No mic", action: "Try the microphone again", run: start },
  }[microphone];
  const { label, action, run } = speaking
    ? { label: "Speaking", action: "Stop speaking", run: interrupt }
    : thinking
      ? { label: "Thinking", action: "Cancel the question", run: interrupt }
      : idle;
  const live = speaking || thinking || microphone === "listening";
  const look = live
    ? "bg-yolk [--edge:var(--color-chilli)]"
    : microphone === "connecting"
      ? "border-dashed! bg-white"
      : "bg-white";

  return (
    <button
      type="button"
      className={`printed-button flex min-h-18 min-w-0 flex-col items-center justify-center text-[min(1.25rem,5.2vw)] leading-tight short:text-lg short:leading-none ${look}`}
      aria-label={`${label}. ${action}`}
      onClick={run}
    >
      {speaking ? (
        <Speaker className="size-8 text-chilli" />
      ) : thinking ? (
        <span className="waiting flex h-8 items-center gap-1.5">
          <i className="size-2.5 rounded-full bg-chilli" />
          <i className="size-2.5 rounded-full bg-chilli" />
          <i className="size-2.5 rounded-full bg-chilli" />
        </span>
      ) : microphone === "listening" ||
        microphone === "connecting" ||
        (invite && microphone === "off") ? (
        <Microphone className={`size-8 ${live ? "text-chilli" : ""}`} />
      ) : microphone === "error" ? (
        <Warning className="size-8 text-chilli" />
      ) : (
        <MicrophoneOff className="size-8" />
      )}
      {label}
    </button>
  );
}

type Side = { label: string; run?: () => void };

/**
 * Back, microphone, Next. A proposed change turns them into No and Yes. Without
 * voice there is no microphone.
 */
export function BottomBar({
  conversation,
  invite,
  left,
  right,
}: {
  conversation: Talk | null;
  invite?: boolean;
  left: Side;
  right: Side;
}) {
  return (
    <div
      className={`grid gap-3 pr-1 pb-1 short:order-first short:*:min-h-16 ${conversation ? "grid-cols-[1fr_1.15fr_1fr]" : "grid-cols-2"}`}
    >
      <button
        className="printed-button min-h-18 bg-white text-[min(1.5rem,6.2vw)]"
        disabled={!left.run}
        onClick={left.run}
      >
        {left.label}
      </button>
      {conversation && (
        <MicrophoneButton conversation={conversation} invite={invite} />
      )}
      <button
        className="printed-button min-h-18 bg-ink text-[min(1.5rem,6.2vw)] leading-tight text-white disabled:bg-white"
        disabled={!right.run}
        onClick={right.run}
      >
        {right.label}
      </button>
    </div>
  );
}

export function TypeInstead({
  onSend,
  autoFocus = true,
  placeholder = "Ask or tell the sous-chef",
}: {
  onSend: (text: string) => void;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  return (
    <form
      className="flex gap-3 pr-1"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const text = (new FormData(form).get("text") as string).trim();
        if (text) onSend(text);
        form.reset();
      }}
    >
      <input
        name="text"
        autoFocus={autoFocus}
        autoComplete="off"
        maxLength={WISH_LENGTH}
        aria-label="Message to the sous-chef"
        placeholder={placeholder}
        className="field"
      />
      <button className="printed-button min-h-14 bg-white px-4 text-xl">
        Send
      </button>
    </form>
  );
}
