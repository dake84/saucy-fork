import {
  cleanItems,
  MAX_SHOWN,
  MAX_WISHES,
  SAID_LENGTH,
  WISH_LENGTH,
  type Direction,
  type DirectionsAnswer,
  type DirectionsRequest,
  type Dish,
  type Household,
  type RefineAnswer,
  type RefineRequest,
  type SuggestRequest,
  type Suggestion,
} from "@saucy-fork/backend/planning";
import { languageExtra, LINES, speechOf } from "@saucy-fork/backend/speech";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useAccount } from "../account";
import { useViewerSpeech } from "../useViewerSpeech";
import { householdExtra, keepRecipe, localId, NotKept } from "../here";
import { HttpError, post } from "../voice/api";
import { isFiller, matchCommand } from "../voice/commands";
import { useConversation } from "../cook/useConversation";
import { PhotoError, preparePhoto } from "./photo";
import {
  dietOf,
  latestOf,
  newestLines,
  portionsOf,
  talkBefore,
  versionsOf,
  type Draft,
  type Spot,
  type usePlan,
} from "./plan";
import { newId } from "../id";
import { amend, goTo, grow, plant, valueOf } from "./tree";

export type Task = "photo" | "directions" | "suggest" | "refine" | "save";
export type Problem = {
  text: string;
  /** A reply is what the sous-chef says, and no failure. */
  kind: "chat" | "login" | "reply";
  retry?: () => void;
  /** The words are back in the field, so it is what to try again with. */
  inField?: boolean;
};

export const TIMEOUT_MS = 120_000;
/** Several taps on the switches are one question. */
const SETTLE_MS = 900;
const MAX_PHOTOS = 4;

/** What the cook reads when a request to the sous-chef brought nothing. */
export function problemOf(
  cause: unknown,
  offline: string,
): Pick<Problem, "kind" | "text"> {
  if (!(cause instanceof HttpError)) return { kind: "chat", text: offline };
  if ([401, 403].includes(cause.status)) {
    return { kind: "login", text: "Please sign in again." };
  }
  // The AI declines.
  if (cause.status === 422) return { kind: "reply", text: cause.message };
  if (cause.status === 429) return { kind: "chat", text: cause.message };
  return { kind: "chat", text: "The sous-chef is not available right now." };
}

/** The date on the cook's own calendar, as YYYY-MM-DD. */
const today = () => new Date().toLocaleDateString("sv-SE");

const clip = (text: string) => text.trim().slice(-SAID_LENGTH).trim();

/** Finds a dish: listens, asks the backend and keeps what comes of it. */
export function usePlanner({
  household,
  dishes,
  store,
  open,
  onOpenDraft,
  onSaved,
}: {
  household: Household | null;
  dishes: Dish[];
  store: ReturnType<typeof usePlan>;
  /** The suggestion on screen, if there is one. */
  open: string | null;
  onOpenDraft: (id: string) => void;
  onSaved: (recipeId: string, then: "read" | "cook") => void;
}) {
  const { now, add, step, writtenNow, setWritten } = store;
  const { role } = useAccount();
  const viewer = useViewerSpeech();
  /** A draft adapted from a German recipe goes on in German. */
  const speechFor = (id: string | null) => {
    const drafts = [...now().drafts, ...writtenNow()];
    const draft = drafts.find((other) => other.id === id);
    return speechOf(draft?.language, viewer);
  };
  const speech = speechFor(open);
  /** What stands in the field of the start page. */
  const [text, setText] = useState("");
  const [task, setTask] = useState<{ name: Task; you: string } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [exchange, setExchange] = useState<{
    you: string;
    answer: string;
  } | null>(null);
  /** The moment a change sticks to the print. */
  const [pressing, setPressing] = useState(false);
  const request = useRef<AbortController>(null);
  // Said, but not worked in yet. A cook who goes on talking adds to it.
  const unsent = useRef("");
  /** Sent while the photo was still being read. */
  const queued = useRef<{ text: string; aloud: boolean }>(null);
  const settling = useRef<ReturnType<typeof setTimeout>>(undefined);
  const typed = useRef(text);

  const heard = useRef<(text: string) => boolean>(() => true);
  const conversation = useConversation({
    voice: role === "visitor" ? "none" : role,
    speech,
    sessionId: () => null,
    // Never called: every sentence is a command to the start page.
    state: () => {
      throw new Error("The start page answers by itself");
    },
    onEvent: () => {},
    onCommand: (text) => heard.current(text),
    topic: () => ({
      speech,
      prompt:
        speech === "german"
          ? "Jemand steht vor dem Kühlschrank, zählt Zutaten mit Mengen auf und sagt der Koch-App, was für ein Gericht es werden soll."
          : "Someone stands at the fridge, names ingredients with their amounts and tells the cooking app what kind of dish it should be.",
      keyterms: [
        ...now().items,
        ...[...now().drafts, ...writtenNow()].flatMap((draft) =>
          latestOf(draft).recipe.ingredients.map(({ name }) => name),
        ),
      ],
    }),
  });
  const { say, interrupt: hush } = conversation;

  /** Words that are not going out after all, in front of what was typed since. */
  const giveBack = useCallback((words: string) => {
    setText((current) => clip(`${words} ${current}`));
  }, []);

  /** Words that waited for a photo which will not send them. */
  const unqueue = useCallback(() => {
    if (queued.current) giveBack(queued.current.text);
    queued.current = null;
  }, [giveBack]);

  const cancel = useCallback(() => {
    clearTimeout(settling.current);
    request.current?.abort();
    unsent.current = "";
    queued.current = null;
    setTask(null);
  }, []);

  /** One request at a time: a new one takes the place of the last. */
  const run = useCallback(
    async <T>(
      name: Task,
      you: string,
      work: (signal: AbortSignal) => Promise<T>,
      done: (answer: T) => void,
      retry: () => void,
      aloud = false,
    ) => {
      clearTimeout(settling.current);
      request.current?.abort();
      // Another request takes the place of the photo.
      if (name !== "photo") unqueue();
      const controller = new AbortController();
      request.current = controller;
      setTask({ name, you });
      setProblem(null);
      setExchange(null);
      try {
        const answer = await work(
          AbortSignal.any([controller.signal, AbortSignal.timeout(TIMEOUT_MS)]),
        );
        if (controller.signal.aborted) return;
        setTask(null);
        done(answer);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setTask(null);
        if (name === "photo") unqueue();
        const known = problemOf(
          cause,
          "No connection. Your list is still here.",
        );
        if (cause instanceof PhotoError || cause instanceof NotKept) {
          setProblem({ text: cause.message, kind: "chat" });
        } else if (known.kind === "login") {
          setProblem(known);
        } else if (known.kind === "reply") {
          // The AI declines. The words are not sent again by themselves.
          unsent.current = "";
          // A photo is no talk, so it is answered like the rest of the screen.
          const text =
            name === "photo"
              ? "The sous-chef cannot help with this photo."
              : known.text;
          if (name === "refine") setExchange({ you, answer: text });
          else setProblem({ text, kind: "reply" });
          if (aloud) say(text);
          // Typed words go back to be changed. Spoken ones would join the
          // next sentence and be declined again.
          else if (name === "directions" && you) giveBack(you);
        } else {
          const text =
            name !== "save"
              ? known.text
              : cause instanceof HttpError && cause.status === 404
                ? "Not saved. The dish is no longer there."
                : "Not saved, there is no connection.";
          const limit = cause instanceof HttpError && cause.status === 429;
          setProblem({
            text: limit ? known.text : text,
            kind: "chat",
            // Trying again would not help before the limit is over.
            retry: limit ? undefined : retry,
            inField: name === "directions" && you !== "",
          });
          if (name === "directions" && you) {
            // Back into the field, where it can be changed.
            unsent.current = "";
            giveBack(you);
          }
        }
      }
    },
    [giveBack, say, unqueue],
  );

  const ask = useCallback(
    async <T>(path: string, body: object, signal: AbortSignal) => {
      // Claude hears who is looking, whatever language the dish is in.
      const sent = {
        ...body,
        ...languageExtra(viewer),
        ...householdExtra(role),
      };
      return (await (await post(path, sent, signal)).json()) as T;
    },
    [role, viewer],
  );

  /** Everything settled about the meal, as the backend wants it. */
  const wanted = () => {
    const spot = now();
    const { items, buy, said, meals, useUp } = spot;
    return {
      items,
      buy,
      said,
      meals,
      useUp,
      diet: dietOf(spot, household),
      portions: portionsOf(spot, household),
      today: today(),
    };
  };

  /** Writes the recipe of a direction, or opens it if it is written. */
  function write(direction: Direction, aloud: boolean) {
    const { title, note } = direction;
    const written = now().drafts.filter((draft) => draft.direction === title);
    if (written.length > 0) {
      onOpenDraft(written[0].id);
      return;
    }
    const talk = talkBefore(now(), direction);
    const body: SuggestRequest = { ...wanted(), direction: { title, note } };
    void run(
      "suggest",
      "",
      (signal) => ask<Suggestion[]>("/suggest", body, signal),
      (suggestions) => {
        const drafts = suggestions.map((result): Draft => {
          const version = { wish: "", result, recipeId: null };
          const versions = plant(version);
          return { id: newId(), direction: title, versions, talk };
        });
        add((spot) => ({ drafts: [...spot.drafts, ...drafts] }));
        if (drafts.length === 1) onOpenDraft(drafts[0].id);
        if (!aloud) return;
        say(
          suggestions.length === 1
            ? LINES[viewer].suggestion(
                suggestions[0].recipe.title,
                suggestions[0].minutes,
              )
            : LINES[viewer].suggestions(suggestions.length),
        );
      },
      () => write(direction, aloud),
      aloud,
    );
  }

  /** Looks for dishes. While a photo is being read, the words wait for it. */
  function search(text: string, aloud: boolean, others = false) {
    if (task?.name === "photo") {
      const earlier = queued.current?.text ?? "";
      queued.current = { text: clip(`${earlier} ${text}`), aloud };
      setTask({ name: "photo", you: queued.current.text });
    } else find(text, aloud, others);
  }

  /** Sends what stands in the field, together with what was said just now. */
  function submit(aloud = false, said = "") {
    const words = `${typed.current} ${said}`.trim();
    typed.current = "";
    setText("");
    search(words, aloud);
  }

  /** Shows where it could go. The recipe is written once the cook chose. */
  function find(text: string, aloud: boolean, others = false) {
    const words = clip(`${unsent.current} ${text}`);
    unsent.current = words;
    const { found, items, said } = now();
    // Everything was taken off the list, so there is nothing to ask about.
    if (!words && !said && items.length === 0) {
      request.current?.abort();
      setTask(null);
      return;
    }
    const titleOf = (recipeId: string) =>
      dishes.find((dish) => dish.recipeId === recipeId)?.title ?? [];
    const body: DirectionsRequest = {
      ...wanted(),
      text: words || null,
      shown: [
        ...(found?.directions ?? []).map(({ title }) => title),
        ...(found?.matches ?? []).flatMap((match) => titleOf(match.recipeId)),
      ].slice(0, MAX_SHOWN),
      others,
    };
    void run(
      "directions",
      words,
      (signal) => ask<DirectionsAnswer>("/directions", body, signal),
      ({ items, decided, ...found }) => {
        unsent.current = "";
        const labels: Record<string, string> = {};
        if (words) labels.words = words;
        if (others) labels.others = "Other ideas";
        step(labels, { items, found, said: clip(`${now().said} ${words}`) });
        if (decided) write(found.directions[0], aloud);
        else if (aloud) {
          say(
            LINES[viewer].directions(
              found.matches.flatMap((match) => titleOf(match.recipeId)),
              found.directions.map(({ title }) => title),
              role === "owner",
            ),
          );
        }
      },
      () => find(words, aloud, others),
      aloud,
    );
  }

  /** What was found no longer fits after a change, so it looks again. */
  function choose(labels: Record<string, string>, change: Partial<Spot>) {
    const searching = task !== null && task.name !== "photo";
    const again = now().found !== null || searching;
    step(labels, change);
    // A photo being read is followed by a search anyway.
    if (!again || task?.name === "photo") return;
    clearTimeout(settling.current);
    request.current?.abort();
    setProblem(null);
    setTask({ name: "directions", you: unsent.current });
    settling.current = setTimeout(() => findLater.current(), SETTLE_MS);
  }

  function look(files: File[]) {
    const chosen = files.slice(0, MAX_PHOTOS);
    void run(
      "photo",
      "",
      async (signal) => {
        const results = await Promise.allSettled(
          chosen.map(async (file) =>
            ask<string[]>("/look", await preparePhoto(file), signal),
          ),
        );
        // What was read is paid for, so one failed photo does not drop it.
        const lists = results.flatMap((result) =>
          result.status === "fulfilled" ? [result.value] : [],
        );
        const failed = results.find((result) => result.status === "rejected");
        const found = lists.flat();
        if (failed && found.length === 0) throw failed.reason;
        return { found, failed: failed?.reason as unknown };
      },
      ({ found, failed }) => {
        const next = queued.current;
        queued.current = null;
        if (found.length === 0) {
          if (next) giveBack(next.text);
          setProblem({
            text: "No food found in this photo. Try another one, or type what you have.",
            kind: "chat",
          });
          return;
        }
        const items = cleanItems([...now().items, ...found]);
        step({ photo: chosen.length > 1 ? "Photos" : "Photo" }, { items });
        if (failed) {
          // A search would take the place of this message, so the cook starts it.
          if (next) giveBack(next.text);
          setProblem(
            failed instanceof PhotoError
              ? { text: failed.message, kind: "chat" }
              : problemOf(failed, "No connection. Not every photo was read."),
          );
          return;
        }
        // Someone who is typing has more to say first.
        const typing =
          document.activeElement instanceof HTMLTextAreaElement ||
          typed.current !== "";
        if (next) findNow.current(next.text, next.aloud);
        else if (!typing) findNow.current("", false);
      },
      () => look(chosen),
    );
  }

  /** A draft is either one of the list or one written apart from it. */
  const change = (id: string, next: (draft: Draft) => Partial<Draft>) => {
    const apply = <T extends Draft>(drafts: T[]) =>
      drafts.map((draft) =>
        draft.id === id ? { ...draft, ...next(draft) } : draft,
      );
    if (writtenNow().some((draft) => draft.id === id)) setWritten(apply);
    else add(({ drafts }) => ({ drafts: apply(drafts) }));
  };
  const draftOf = (id: string) =>
    [...now().drafts, ...writtenNow()].find((other) => other.id === id);

  function refine(id: string, wish: string, aloud: boolean) {
    const draft = draftOf(id);
    if (!draft) return;
    const words = `${unsent.current} ${wish}`.trim().slice(-WISH_LENGTH).trim();
    unsent.current = words;
    const spot = now();
    // A recipe from a text has nothing to do with the list or its switches,
    // and a saved recipe is adapted as it is.
    const apart = writtenNow().find((other) => other.id === id);
    const listed = apart ? [] : [...spot.items, ...spot.buy];
    const body: RefineRequest = {
      items: cleanItems(
        draft.of
          ? latestOf(draft).recipe.ingredients.map(({ name }) => name)
          : listed,
      ),
      diet: apart
        ? apart.diet
        : dietOf(draft.of ? { ...spot, diet: null } : spot, household),
      suggestion: latestOf(draft),
      wishes: versionsOf(draft)
        .slice(1)
        .map(({ value }) => value.wish)
        .slice(-MAX_WISHES),
      wish: words,
    };
    void run(
      "refine",
      words,
      (signal) => ask<RefineAnswer>("/refine", body, signal),
      ({ answer, suggestion: result }) => {
        unsent.current = "";
        change(id, ({ versions, talk }) => ({
          versions: result
            ? grow(versions, {
                wish: words,
                // The source stays through every change.
                result: { ...result, sourceUrl: latestOf(draft).sourceUrl },
                recipeId: null,
              })
            : versions,
          talk: newestLines([
            ...talk,
            { role: "user", text: words },
            { role: "assistant", text: answer },
          ]),
        }));
        if (result) setPressing(true);
        setExchange({ you: words, answer });
        if (aloud) say(answer);
      },
      () => refine(id, "", aloud),
      aloud,
    );
  }

  /** Back to an earlier version, or over to another attempt. */
  function showVersion(id: string, version: string) {
    hush();
    cancel();
    setExchange(null);
    setProblem(null);
    change(id, ({ versions }) => ({ versions: goTo(versions, version) }));
  }

  /** The same for the start page. */
  function showSpot(id: string) {
    hush();
    cancel();
    setProblem(null);
    store.back(id);
  }

  /** The cook's yes. Until here nothing left this phone for the cookbook. */
  function save(id: string, then: "read" | "cook") {
    const draft = draftOf(id);
    if (!draft) return;
    hush();
    const version = valueOf(draft.versions);
    if (version.recipeId) return onSaved(version.recipeId, then);
    const { of } = draft;
    // Without a change there is no variant.
    if (of && versionsOf(draft).length < 2) return;
    void run(
      "save",
      "",
      async (signal) => {
        // A guest's recipe stays in this browser, without the talk.
        if (role !== "owner") {
          const { recipe, minutes, sourceUrl } = version.result;
          const id = localId();
          const recipeId = keepRecipe(
            recipe,
            minutes,
            of ?? null,
            id,
            sourceUrl,
            draft.language,
          );
          return { recipeId };
        }
        return await ask<{ recipeId: string }>(
          of ? "/save-variant" : "/save",
          { ...version.result, talk: draft.talk, sourceId: of },
          signal,
        );
      },
      ({ recipeId }) => {
        change(id, ({ versions }) => ({
          versions: amend(versions, { ...version, recipeId }),
        }));
        onSaved(recipeId, then);
      },
      () => save(id, then),
    );
  }

  // Both run after a wait, when the functions of that render are out of date.
  const findNow = useRef(find);
  const findLater = useRef(() => {});
  useLayoutEffect(() => {
    findNow.current = find;
    typed.current = text;
    findLater.current = () => find("", false);
  });

  useLayoutEffect(() => {
    heard.current = (text) => {
      const command = matchCommand(text, {
        proposal: open !== null,
        ringing: false,
      });
      if (command === "stop") {
        hush();
        cancel();
      } else if (command === "yes") {
        // While a change is on its way, the yes would save the version before.
        if (open !== null && !task) save(open, "cook");
      } else if (command) hush();
      else if (isFiller(text)) return true;
      else if (open !== null) refine(open, text, true);
      else submit(true, text);
      return true;
    };
  });

  useEffect(() => {
    if (!pressing) return;
    const timeout = setTimeout(() => setPressing(false), 500);
    return () => clearTimeout(timeout);
  }, [pressing]);

  // The answer recedes once it is read.
  useEffect(() => {
    if (!exchange || conversation.speaking) return;
    const timeout = setTimeout(
      () => setExchange(null),
      Math.max(6000, exchange.answer.length * 80),
    );
    return () => clearTimeout(timeout);
  }, [exchange, conversation.speaking]);

  useEffect(() => () => clearTimeout(settling.current), []);

  // What was asked on one page must not change another.
  useEffect(
    () => () => {
      cancel();
      setExchange(null);
      setProblem(null);
    },
    [cancel, open],
  );

  return {
    text,
    setText,
    task,
    problem: problem ?? conversation.problem,
    retry: problem?.inField && text ? () => submit() : problem?.retry,
    dismissProblem: () => {
      setProblem(null);
      conversation.dismissProblem();
    },
    exchange:
      exchange ??
      (task?.name === "refine" ? { you: task.you, answer: "" } : null),
    pressing,
    search,
    submit,
    choose,
    write,
    look,
    refine,
    showVersion,
    showSpot,
    save,
    cancel,
    conversation: {
      ...conversation,
      thinking: task !== null,
      interrupt: () => {
        hush();
        cancel();
      },
    },
  };
}

export type Planner = ReturnType<typeof usePlanner>;
