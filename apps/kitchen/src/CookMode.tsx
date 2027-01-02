import {
  applyChange,
  sameRecipe,
  type CookEvent,
  type CookRecipe,
} from "@saucy-fork/backend/cooking";
import {
  amountsAloud,
  languageCode,
  languageExtra,
  LINES,
  type Speech,
} from "@saucy-fork/backend/speech";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SignInFor } from "./AccountGate";
import { useAccount, type Role } from "./account";
import {
  changedSteps,
  groupByStep,
  listDifferences,
  type Versions,
} from "./cook/changes";
import { ClosingScreen, SavedScreen } from "./cook/ClosingScreen";
import {
  BottomBar,
  Elsewhere,
  ExchangePanel,
  ProblemNote,
  Timers,
  TypeInstead,
} from "./cook/Dock";
import { IngredientsScreen } from "./cook/IngredientsScreen";
import {
  isChanged,
  sameResult,
  useSession,
  withTimer,
  type Session,
  type Timer,
} from "./cook/session";
import { Scrollable } from "./cook/Scrollable";
import { StepHeader, StepScreen } from "./cook/StepScreen";
import { useConversation } from "./cook/useConversation";
import { useTimers } from "./cook/useTimers";
import { useWakeLock } from "./cook/useWakeLock";
import { DishPhoto } from "./home/DishPhoto";
import { OwnPhoto } from "./home/OwnPhoto";
import { usePhotos } from "./home/usePhotos";
import { keepNotes, keepRecipe, localId, NotKept, removeRecipe } from "./here";
import type { Start } from "./route";
import { useRecipeSpeech, useViewerSpeech } from "./useViewerSpeech";
import { useVoiceLeft } from "./voice/allowance";
import { HttpError, post } from "./voice/api";
import { matchCommand } from "./voice/commands";

const MAX_NOTES = 20;

const isRinging = (timer: Timer) => timer.endsAt <= Date.now();

export default function CookMode({
  initial,
  start,
  onSignIn,
  onHome,
}: {
  initial: Session;
  /** What the cook chose at the dish. Without it both are offered here. */
  start?: Start;
  onSignIn: () => void;
  onHome: () => void;
}) {
  const { role } = useAccount();
  const ai = role !== "visitor";
  const { session, latest, update, reset } = useSession(initial);
  const { phase, step, original, recipe, proposal } = session;
  const { timers, notes, draft } = session;
  const changed = isChanged(session);
  const speech = useRecipeSpeech(session.language);
  /** Claude hears who cooks; the voice speaks the language of the recipe. */
  const viewer = useViewerSpeech();
  const lines = LINES[speech];
  const [typing, setTyping] = useState(false);
  const [backwards, setBackwards] = useState(false);
  const [pressing, setPressing] = useState(false);
  const [askedLeftovers, setAskedLeftovers] = useState(false);
  const proposedAt = useRef(0);
  const [saving, setSaving] = useState<
    "no" | "yes" | "failed" | "refused" | "notKept"
  >("no");
  const [notKept, setNotKept] = useState("");

  /** The version the saved cooking belongs to. */
  const [savedId, setSavedId] = useState<string>();

  const conversation = useConversation({
    state: () => {
      const now = latest.current;
      return {
        phase: now.phase === "closing" ? "closing" : "cooking",
        step: now.step,
        notes: now.notes,
        recipe: now.recipe,
        changed: isChanged(now),
        proposal: now.proposal,
        ...languageExtra(viewer),
        timers: now.timers.map(({ label, endsAt }) => ({
          label,
          secondsLeft: Math.round((endsAt - Date.now()) / 1000),
        })),
      };
    },
    voice: role === "visitor" ? "none" : role,
    speech,
    // Only the owner's talk is kept as text.
    sessionId: () => (role === "owner" ? latest.current.id : null),
    topic: () => {
      const { title, ingredients, steps } = latest.current.recipe;
      const german = speech === "german";
      return {
        speech,
        prompt: german
          ? `Jemand kocht am Herd „${title}“ und spricht mit der Koch-App: über Schritte, Mengen, Zutaten, Timer und Änderungen am Rezept.`
          : `Someone is cooking “${title}” and talks to the cooking app about steps, amounts, ingredients, timers and changes to the recipe.`,
        keyterms: [
          ...ingredients.map(({ name }) => name),
          ...steps.flatMap(({ timer }) => (timer ? [timer.label] : [])),
          ...(german
            ? ["weiter", "zurück", "nochmal", "Timer"]
            : ["next", "back", "repeat", "timer"]),
        ],
      };
    },
    onEvent: handleEvent,
    onCommand: handleCommand,
  });
  const { tell, say, chime, interrupt } = conversation;
  const listening = conversation.microphone === "listening";

  function showStep(index: number) {
    const last = latest.current.recipe.steps.length - 1;
    const target = Math.max(0, Math.min(last, index));
    setBackwards(target < latest.current.step);
    update({ step: target, phase: "cooking" });
  }

  function readStep() {
    interrupt();
    say(latest.current.recipe.steps[latest.current.step].text);
  }

  /** Asked for again, the step comes with its amounts. */
  function repeatStep() {
    const { recipe, step } = latest.current;
    readStep();
    const amounts = amountsAloud(recipe, step, speech);
    if (amounts) say(`${amounts}.`);
  }

  function startClosing(aloud: boolean) {
    update({ phase: "closing", proposal: null });
    setTyping(false);
    tell(lines.closing, "", aloud);
  }

  function go(direction: 1 | -1, aloud: boolean) {
    const now = latest.current;
    interrupt();
    conversation.close();
    if (direction === 1 && now.step === now.recipe.steps.length - 1) {
      startClosing(aloud);
      return;
    }
    // From the closing talk, back means the last step again.
    showStep(now.phase === "closing" ? now.step : now.step + direction);
    if (aloud) readStep();
  }

  function addNote(text: string) {
    const all = [...latest.current.notes, text.slice(0, 500)];
    update({ notes: all.slice(-MAX_NOTES) });
  }

  function settleProposal(accept: boolean) {
    const now = latest.current;
    if (!now.proposal) return;
    if (!accept) {
      update({ proposal: null });
      return;
    }
    // A timer that already runs for a changed step follows the change.
    const running = now.timers.map((timer) => {
      for (const { index, timer: next } of now.proposal!.steps) {
        const old = now.recipe.steps[index].timer;
        if (!next || old?.label !== timer.label || isRinging(timer)) continue;
        const more = (next.minutes - old.minutes) * 60_000;
        return { ...timer, label: next.label, endsAt: timer.endsAt + more };
      }
      return timer;
    });
    const next = applyChange(now.recipe, now.proposal);
    update({
      recipe: next,
      marked: [...now.marked, ...changedSteps(now.recipe, next, now.step)],
      proposal: null,
      changes: now.changes + 1,
      timers: running.sort((a, b) => a.endsAt - b.endsAt),
    });
    setPressing(true);
  }

  function answerProposal(accept: boolean, said: string, aloud: boolean) {
    settleProposal(accept);
    tell(accept ? lines.changed : lines.unchanged, said, aloud);
  }

  /** A guest's cooking stays in this browser. */
  function keepHere() {
    const {
      id,
      recipeId,
      original,
      recipe,
      notes,
      draft,
      sourceUrl,
      language,
    } = latest.current;
    const version = localId(id);
    const changed = !sameRecipe(recipe, original);
    try {
      if (changed) {
        keepRecipe(recipe, null, recipeId, version, sourceUrl, language);
      }
      // The changes were taken back after the version had been saved.
      else removeRecipe(version);
      if (notes.length > 0) keepNotes(changed ? version : recipeId, notes);
      // Claude writes an idea in the language of who cooks.
      if (draft) {
        const id = `${version}_idea`;
        keepRecipe(draft, null, null, id, undefined, languageCode(viewer));
      }
    } catch (cause) {
      if (!(cause instanceof NotKept)) throw cause;
      setNotKept(cause.message);
      setSaving("notKept");
      return;
    }
    setSaving("no");
    conversation.stop();
    conversation.close();
    update({ phase: "saved" });
  }

  async function save() {
    if (role !== "owner") return keepHere();
    if (saving === "yes") return;
    setSaving("yes");
    const isClosing = () => latest.current.phase === "closing";
    try {
      let sent: Session;
      // Sent again if something was added meanwhile. The last one counts.
      do {
        sent = latest.current;
        const response = await post(
          "/finish",
          {
            sessionId: sent.id,
            recipeId: sent.recipeId,
            recipe: sent.recipe,
            notes: sent.notes,
            draft: sent.draft,
          },
          AbortSignal.timeout(20_000),
        );
        // Missing from a backend that takes no photos of dishes.
        const answer = (await response.json().catch(() => null)) as {
          recipeId?: string | null;
        } | null;
        setSavedId(answer?.recipeId ?? undefined);
      } while (isClosing() && !sameResult(sent, latest.current));
      setSaving("no");
      // The cook may have gone back to a step and saves again later.
      if (!isClosing()) return;
      conversation.stop();
      conversation.close();
      update({ phase: "saved" });
    } catch (cause) {
      if (cause instanceof HttpError && [401, 403].includes(cause.status)) {
        conversation.report(cause, "chat");
        setSaving("refused");
      } else setSaving("failed");
    }
  }

  /** May return what is to be done once the whole answer is here. */
  function handleEvent(event: CookEvent) {
    const now = latest.current;
    // Too late to be stored, so it must not look as if it were.
    if (now.phase === "saved") return;
    if (event.type === "step") showStep(event.index);
    else if (event.type === "timer") {
      update({ timers: withTimer(now.timers, event.label, event.minutes) });
    } else if (event.type === "stopTimer") {
      update({ timers: now.timers.filter((t) => t.label !== event.label) });
    } else if (event.type === "note") addNote(event.text);
    else if (event.type === "proposal") {
      update({ proposal: event.change });
    } else if (event.type === "answer") settleProposal(event.accept);
    else if (event.type === "draft") update({ draft: event.recipe });
    else if (event.type === "finish") {
      if (now.phase !== "closing") {
        update({ phase: "closing", proposal: null });
      } else if (role === "owner") void save();
      // Saved at once, a guest would lose what the answer still brings.
      else {
        return () => {
          if (latest.current.phase === "closing") keepHere();
        };
      }
    }
  }

  function handleCommand(text: string): boolean {
    const now = latest.current;
    const command = matchCommand(text, {
      proposal: now.proposal !== null,
      ringing: now.timers.some(isRinging),
    });
    if (!command) return false;
    if (command === "yes" || command === "no") {
      answerProposal(command === "yes", text, true);
      return true;
    }
    if (command === "dismiss") {
      interrupt();
      update({ timers: now.timers.filter((timer) => !isRinging(timer)) });
      return true;
    }
    // In the closing talk "weiter" and "fertig" are answers, not steps.
    if (now.phase !== "cooking" && command === "next") return false;
    if (command === "stop") {
      interrupt();
      conversation.close();
    } else if (command === "repeat") {
      if (now.phase === "cooking") repeatStep();
      else return false;
    } else go(command === "next" ? 1 : -1, true);
    return true;
  }

  // A guest's spoken characters are counted, so only a talking app says it.
  const announces = role === "owner" || listening;
  const announce = useCallback(
    (label: string) => {
      if (announces) say(LINES[speech].timer(label));
    },
    [announces, say, speech],
  );
  const now = useTimers(
    timers,
    latest,
    update,
    useMemo(() => ({ chime, announce }), [chime, announce]),
  );
  const startTimer = ({
    label,
    minutes,
  }: {
    label: string;
    minutes: number;
  }) => {
    update({ timers: withTimer(latest.current.timers, label, minutes) });
  };

  // Also for a proposal that came up on another device.
  useEffect(() => {
    proposedAt.current = Date.now();
  }, [proposal]);

  // Another device may leave the steps; without their buttons nothing listens.
  const { stop } = conversation;
  useEffect(() => {
    if (phase === "ingredients" || phase === "saved") stop();
  }, [phase, stop]);

  // A phone that sleeps does not ring.
  useWakeLock(phase === "cooking" || phase === "closing" || timers.length > 0);

  useEffect(() => {
    if (!pressing) return;
    const timeout = setTimeout(() => setPressing(false), 500);
    return () => clearTimeout(timeout);
  }, [pressing]);

  const proposed = useMemo<CookRecipe | null>(
    () => (proposal ? applyChange(recipe, proposal) : null),
    [proposal, recipe],
  );
  const versions: Versions = { original, current: recipe, proposed };
  const asking = phase === "cooking" && proposal !== null;
  const open = conversation.open || asking;
  const begun = step > 0 || session.changes > 0;

  // The text of this step is on screen, its amounts may be further down.
  const elsewhere = proposed
    ? listDifferences(recipe, proposed, step).filter(
        (difference) =>
          difference.kind === "amount" || difference.step !== step,
      )
    : [];

  // An accepted change may have been taken back since.
  const stillChanged = changedSteps(original, recipe);
  const marked = [
    ...session.marked.filter((index) => stillChanged.includes(index)),
    ...(proposed ? changedSteps(recipe, proposed, step) : []),
  ];

  /** What the buttons left and right of the microphone do. */
  const sides = () => {
    if (asking) {
      const answer = (accept: boolean) => {
        // A tap meant for Next must not accept a change that just came up.
        if (Date.now() - proposedAt.current < 800) return;
        answerProposal(accept, accept ? lines.yes : lines.no, listening);
      };
      return {
        left: { label: "No", run: () => answer(false) },
        right: { label: "Yes", run: () => answer(true) },
      };
    }
    if (phase === "closing") {
      return {
        left: { label: "Back", run: () => go(-1, false) },
        right:
          saving === "yes"
            ? { label: "Saving" }
            : {
                label: "Save",
                // The answer may bring a draft or a note.
                run: conversation.thinking ? undefined : () => void save(),
              },
      };
    }
    const last = step === recipe.steps.length - 1;
    return {
      left: { label: "Back", run: step ? () => go(-1, listening) : undefined },
      right: {
        label: last ? "Finish" : "Next",
        run: () => go(1, listening),
      },
    };
  };

  /** Step by step leaves the microphone off and reads nothing aloud. */
  const begin = (start: Start) => {
    update({ phase: "cooking" });
    if (start === "steps" || !ai) return;
    conversation.start();
    readStep();
  };

  const voiceLeft = useVoiceLeft(listening);

  return (
    <div className="grid h-dvh overflow-hidden grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] short:grid-cols-[minmax(0,1fr)_21rem] short:grid-rows-[auto_minmax(0,1fr)]">
      {phase === "cooking" ? (
        <StepHeader
          title={recipe.title}
          step={step}
          steps={recipe.steps.length}
          marked={marked}
          changes={session.changes}
          typing={typing}
          onClose={() => {
            conversation.stop();
            interrupt();
            conversation.close();
            update({ phase: "ingredients" });
          }}
          onType={ai ? () => setTyping(!typing) : undefined}
        />
      ) : (
        <div className="short:col-span-2" />
      )}

      <div className="relative min-h-0">
        <Scrollable
          key={`${phase} ${step}`}
          as="main"
          className="h-full overflow-x-hidden overflow-y-auto"
          room="h-[calc(100%-1rem)]! short:h-full!"
          button="-bottom-4 left-1/2 h-8 w-16 -translate-x-1/2 short:right-0 short:bottom-2 short:left-auto short:h-14 short:w-8 short:translate-x-1/2"
        >
          <div className="relative flex min-h-full flex-col">
            {phase === "cooking" && (
              <div className="absolute inset-x-0 top-0 h-28 bg-chilli" />
            )}
            {phase === "ingredients" && (
              <IngredientsScreen
                versions={{ ...versions, proposed: null }}
                changes={session.changes}
                onHome={onHome}
              />
            )}
            {phase === "cooking" && (
              <StepScreen
                versions={versions}
                step={step}
                compact={open}
                pressing={pressing}
                backwards={backwards}
                lastAnswer={conversation.exchange?.answer ?? ""}
                timerRunning={timers.some(
                  ({ label }) =>
                    label === (proposed ?? recipe).steps[step].timer?.label,
                )}
                crowded={timers.length > 0}
                onRead={ai ? repeatStep : undefined}
                onStartTimer={() => startTimer(recipe.steps[step].timer!)}
                onLastAnswer={conversation.reopen}
              />
            )}
            {phase === "closing" && (
              <ClosingScreen
                role={role}
                original={original}
                recipe={recipe}
                changed={changed}
                notes={notes}
                draft={draft}
                canSaveIdea={askedLeftovers && !conversation.thinking}
                onAddNote={addNote}
                onRemoveNote={(index) =>
                  update({ notes: notes.filter((_, at) => at !== index) })
                }
                onLeftovers={(text) => {
                  setAskedLeftovers(true);
                  void conversation.ask(`[Left over] ${text}`, text);
                }}
                onSaveIdea={() =>
                  void conversation.ask(
                    "[Save this leftover idea as a recipe]",
                    "Save it as a recipe",
                  )
                }
                onRemoveDraft={() => update({ draft: null })}
              />
            )}
            {phase === "saved" && (
              <SavedScreen
                role={role}
                changed={changed}
                notes={notes}
                draft={draft}
              >
                {role === "owner" && savedId && (
                  <SavedPhoto recipeId={savedId} onSignIn={onSignIn} />
                )}
              </SavedScreen>
            )}
          </div>
        </Scrollable>
      </div>

      <footer className="relative flex min-h-0 flex-col border-t-3 border-ink bg-ground pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] short:border-t-0 short:border-l-3 short:pt-2">
        <Scrollable
          className="short:min-h-0 short:overflow-y-auto"
          room="short:mb-4"
          button="bottom-1 left-1/2 h-6 w-16 -translate-x-1/2"
        >
          <div className="mx-auto grid max-w-5xl px-4 grid-cols-1 gap-3 short:gap-2">
            <Timers
              timers={timers}
              now={now}
              compact={open}
              onStop={(id) =>
                update({ timers: timers.filter((timer) => timer.id !== id) })
              }
            />
            {(phase === "cooking" || phase === "closing") && (
              <>
                <ProblemNote conversation={conversation} onSignIn={onSignIn} />
                {saving === "failed" && (
                  <p role="alert" className="text-xl font-bold text-chilli">
                    Not saved, there is no connection. Tap Save to try again.
                  </p>
                )}
                {saving === "refused" && (
                  <p role="alert" className="text-xl font-bold text-chilli">
                    Not saved yet. Sign in, then tap Save again.
                  </p>
                )}
                {saving === "notKept" && (
                  <p role="alert" className="text-xl font-bold text-chilli">
                    Not saved. {notKept}
                  </p>
                )}
                <div className="-mb-3">
                  <ExchangePanel conversation={conversation} open={open}>
                    {asking && (
                      <Elsewhere
                        differences={groupByStep(elsewhere, step)}
                        step={step}
                        onShowStep={showStep}
                      />
                    )}
                  </ExchangePanel>
                </div>
                {typing && <TypeInstead onSend={conversation.handle} />}
                <BottomBar
                  conversation={ai ? conversation : null}
                  {...sides()}
                />
                {!ai && phase === "cooking" && (
                  <SignInFor
                    what="talk with the sous-chef"
                    className="text-center"
                  />
                )}
                {role === "guest" && voiceLeft && (
                  <p className="-mt-1 text-center text-lg leading-tight text-soft">
                    {voiceLeft}
                  </p>
                )}
              </>
            )}
            {phase === "ingredients" && (
              <StartButtons
                role={role}
                speech={speech}
                start={ai ? start : "steps"}
                step={begun ? step : null}
                onBegin={begin}
                onReset={reset}
              />
            )}
            {phase === "saved" && (
              <div className="grid grid-cols-2 gap-3 pr-1 pb-1">
                <button
                  className="printed-button min-h-18 bg-white px-2 text-2xl leading-tight"
                  onClick={() => {
                    setAskedLeftovers(false);
                    reset();
                  }}
                >
                  Back to the recipe
                </button>
                <button
                  className="printed-button min-h-18 bg-ink px-2 text-2xl leading-tight text-white"
                  onClick={onHome}
                >
                  All dishes
                </button>
              </div>
            )}
          </div>
        </Scrollable>
      </footer>
    </div>
  );
}

/** The dish that was just cooked, with the offer to photograph it. */
function SavedPhoto({
  recipeId,
  onSignIn,
}: {
  recipeId: string;
  onSignIn: () => void;
}) {
  const photo = usePhotos([recipeId])[recipeId];
  return (
    <div className="mt-8 grid gap-6">
      <DishPhoto
        photo={photo}
        alt="The finished dish"
        sizes="(min-width: 768px) 720px, 100vw"
        className="aspect-[4/3] w-full sm:aspect-video"
      />
      <OwnPhoto recipeId={recipeId} onSignIn={onSignIn} />
    </div>
  );
}

/** What happens to the words, which differs for the owner's kitchen. */
function about(role: Role, start: Start | undefined, speech: Speech) {
  const kept =
    role === "owner"
      ? "kept as text for 30 days, and with a version you change. Only you see it."
      : "sent to the AI to answer you, and not kept.";
  if (start === "talk") {
    const words = speech === "german" ? "“weiter”, “zurück”" : "“next”, “back”";
    return `Turns on sound and microphone. Say ${words} or just ask. What is said is ${kept}`;
  }
  if (start === "steps") {
    return `The microphone stays off, you tap through the steps. What you ask is ${kept}`;
  }
  return `“Talk” turns on the microphone and reads the steps aloud, “Step by step” leaves the microphone off. What is said or typed is ${kept}`;
}

/** The one start chosen at the dish, or both where nothing was chosen yet. */
function StartButtons({
  role,
  speech,
  start,
  step,
  onBegin,
  onReset,
}: {
  role: Role;
  speech: Speech;
  start: Start | undefined;
  /** Where cooking goes on, or null if it has not begun. */
  step: number | null;
  onBegin: (start: Start) => void;
  onReset: () => void;
}) {
  const main = "printed-button min-h-18 w-full";
  const resume = step === null ? null : `Continue at step ${step + 1}`;
  return (
    <div className="pr-1 pb-1">
      {start ? (
        <button
          className={`${main} bg-ink text-3xl text-white`}
          onClick={() => onBegin(start)}
        >
          {resume ??
            (start === "talk" ? "Start talking" : "Start step by step")}
        </button>
      ) : (
        <>
          {resume && (
            <p className="mb-2 text-center text-xl font-bold">{resume}</p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <button
              className={`${main} bg-white px-2 text-2xl leading-tight`}
              onClick={() => onBegin("steps")}
            >
              Step by step
            </button>
            <button
              className={`${main} bg-ink px-2 text-2xl leading-tight text-white`}
              onClick={() => onBegin("talk")}
            >
              Talk
            </button>
          </div>
        </>
      )}
      <p className="mt-3 text-center text-lg leading-snug text-soft">
        {step !== null ? (
          <button
            className="min-h-11 px-3 font-bold text-ink underline decoration-2 underline-offset-3"
            onClick={onReset}
          >
            Start over
          </button>
        ) : role === "visitor" ? null : (
          about(role, start, speech)
        )}
      </p>
      {role === "visitor" && (
        <SignInFor what="talk with the sous-chef" className="text-center" />
      )}
    </div>
  );
}
