import type {
  ChatRequest,
  ChatTurn,
  CookEvent,
  TranscriptLine,
} from "@saucy-fork/backend/cooking";
import type { Speech } from "@saucy-fork/backend/speech";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { HttpError, post } from "../voice/api";
import { isEcho, isFiller, normalize } from "../voice/commands";
import { hasSpare, listen, type Listener, type Topic } from "../voice/listen";
import { Speaker } from "../voice/speaker";
import { Transcript } from "../voice/transcript";

export type Microphone = "off" | "connecting" | "listening" | "error";
export type Exchange = { you: string; answer: string };
export type Problem = {
  text: string;
  kind: "voice" | "chat" | "login";
  /** Shown without the warning tones. */
  silent?: boolean;
};

type Handlers = {
  /** "none" neither speaks nor asks: for a visitor. */
  voice: "owner" | "guest" | "none";
  /** The language it speaks. */
  speech: Speech;
  /** Under which id the talk is kept as text. Null keeps nothing. */
  sessionId: () => string | null;
  /** Everything Claude needs to know, except the history. */
  state: () => Omit<ChatRequest, "history">;
  /** What it returns is done once the whole answer has arrived. */
  onEvent: (event: CookEvent) => void | (() => void);
  /** Handles a spoken command. False sends the text to Claude. */
  onCommand: (text: string) => boolean;
  /** What the talk is about, for the speech recognition. */
  topic: () => Topic;
};

const RETRIES = 4;
const STABLE_MS = 10_000;
const ANSWER_TIMEOUT_MS = 45_000;
// Listening is paid for as long as the connection is open, so it ends early.
// Only a tap turns the microphone on again.
const QUIET_MS = 5 * 60_000;
const SESSION_MS = 60 * 60_000;
const AWAY_MS = 10_000;
const SESSION_OVER = "Microphone off after an hour. Tap it to talk.";
const AWAY = "Microphone off while you were away. Tap it to talk.";

const NO_CONNECTION = "No connection. Recipe, timers and buttons still work.";
const DROPPED =
  "The voice connection dropped. Tap the microphone to try again.";

function microphoneProblem(cause: unknown): string | null {
  if (!navigator.mediaDevices) {
    return "The microphone needs a secure page (https). The buttons work.";
  }
  const name = cause instanceof DOMException ? cause.name : "";
  if (name === "NotAllowedError") {
    return "The microphone is blocked. Allow it in the browser settings, or use the buttons.";
  }
  if (name === "NotFoundError") {
    return "No microphone found. The buttons work without it.";
  }
  if (name === "NotReadableError") {
    return "Another app is using the microphone. The buttons work without it.";
  }
  return null;
}

/** Listens, asks Claude and speaks the answer. Knows nothing about recipes. */
export function useConversation(handlers: Handlers) {
  const [microphone, setMicrophone] = useState<Microphone>("off");
  const [thinking, setThinking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [heard, setHeard] = useState("");
  const [exchange, setExchange] = useState<Exchange | null>(null);
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const current = useRef(handlers);
  useLayoutEffect(() => {
    current.current = handlers;
  });

  const history = useRef<ChatTurn[]>([]);
  const speaker = useRef<Speaker>(null);
  const [transcript] = useState(() => new Transcript());
  const request = useRef<AbortController>(null);
  const listener = useRef<Listener>(null);
  const quiet = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Whether the cook wants the microphone on, also while it reconnects.
  const wanted = useRef(false);
  // Ends the connection. A late callback of an ended one is ignored.
  const connection = useRef<AbortController>(null);
  const lastHeardAt = useRef(0);
  const startedAt = useRef(0);

  const report = useCallback((cause: unknown, kind: Problem["kind"]) => {
    if (cause instanceof HttpError && [401, 403].includes(cause.status)) {
      setProblem({ text: "Please sign in again.", kind: "login" });
    } else if (cause instanceof HttpError && cause.status === 429) {
      // It says which limit is reached and when it goes on.
      setProblem((last) =>
        last?.text === cause.message ? last : { text: cause.message, kind },
      );
    } else if (kind === "voice") {
      const text = "No sound right now. Answers appear here.";
      // Every sentence fails then. Once is enough.
      setProblem((last) => (last?.text === text ? last : { text, kind }));
    } else if (cause instanceof HttpError) {
      setProblem({ text: "The sous-chef is not available right now.", kind });
    } else {
      setProblem({ text: NO_CONNECTION, kind });
    }
  }, []);

  const getSpeaker = useCallback(
    () =>
      (speaker.current ??= new Speaker(
        (cause) => report(cause, "voice"),
        (milliseconds) => {
          if (milliseconds > 0) setSpeaking(true);
          // Short gaps between sentences are not the end.
          clearTimeout(quiet.current);
          quiet.current = setTimeout(
            () => setSpeaking(false),
            milliseconds + 500,
          );
        },
        () => current.current.speech,
        current.current.voice === "guest",
      )),
    [report],
  );

  const say = useCallback(
    (sentence: string) => {
      if (current.current.voice === "none") return;
      const speaker = getSpeaker();
      void speaker.say(sentence);
      listener.current?.said(speaker.spoken.trim());
    },
    [getSpeaker],
  );

  const addTurn = useCallback((turn: ChatTurn) => {
    // The server rejects longer texts.
    const clipped = { ...turn, text: turn.text.slice(0, 2000) };
    history.current = [...history.current, clipped].slice(-20);
  }, []);

  /** Keeps a line of the talk for later. */
  const note = useCallback(
    (
      role: TranscriptLine["role"],
      text: string,
      outcome: TranscriptLine["outcome"],
    ) => {
      const sessionId = current.current.sessionId();
      // Nothing is kept, but the caller may still change the line.
      if (sessionId === null) return { at: Date.now(), role, text, outcome };
      return transcript.add(sessionId, role, text, outcome);
    },
    [transcript],
  );

  const interrupt = useCallback(() => {
    request.current?.abort();
    speaker.current?.interrupt();
  }, []);

  /** Shows and speaks a sentence of the app as part of the conversation. */
  const tell = useCallback(
    (answer: string, you = "", aloud = true) => {
      interrupt();
      if (you) addTurn({ role: "user", text: you });
      addTurn({ role: "assistant", text: answer });
      note("assistant", answer, "answer");
      setExchange({ you, answer });
      setOpen(true);
      if (aloud) say(answer);
    },
    [addTurn, interrupt, note, say],
  );

  const requestAnswer = useCallback(
    async (text: string, shown: string) => {
      interrupt();
      const controller = new AbortController();
      request.current = controller;
      const { signal } = controller;
      addTurn({ role: "user", text });
      setProblem(null);
      setExchange({ you: shown, answer: "" });
      setOpen(true);
      setThinking(true);

      let answer = "";
      let pending = "";
      let timedOut = false;
      let refused = false;
      // Set while the answer is read.
      let afterwards = undefined as (() => void) | void;
      let deadline: ReturnType<typeof setTimeout> | undefined;
      const extend = () => {
        clearTimeout(deadline);
        deadline = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, ANSWER_TIMEOUT_MS);
      };

      const receive = (event: CookEvent) => {
        if (event.type === "text") {
          answer += event.delta;
          pending += event.delta;
          setExchange({ you: shown, answer });
          // Speak each sentence as soon as it is complete.
          const end = /^(.*[.!?:])\s+/s.exec(pending);
          if (end) {
            say(end[1]);
            pending = pending.slice(end[0].length);
          }
        } else if (event.type === "refusal") {
          refused = true;
          answer = pending = "";
          speaker.current?.interrupt();
          // Sent again, it would only be declined again.
          history.current = history.current.slice(0, -1);
        } else if (event.type === "error") {
          setProblem({
            text: event.limit
              ? event.message
              : "The sous-chef is not available right now.",
            kind: "chat",
          });
        } else afterwards = current.current.onEvent(event) ?? afterwards;
      };

      try {
        extend();
        const response = await post(
          "/chat",
          { history: history.current, ...current.current.state() },
          signal,
        );
        const reader = response
          .body!.pipeThrough(new TextDecoderStream())
          .getReader();
        let buffered = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done || signal.aborted) break;
          extend();
          const lines = (buffered + value).split("\n");
          buffered = lines.pop() ?? "";
          for (const line of lines) receive(JSON.parse(line) as CookEvent);
        }
        if (pending.trim() && !signal.aborted) say(pending.trim());
      } catch (cause) {
        if (!signal.aborted) report(cause, "chat");
      }
      clearTimeout(deadline);
      if (timedOut) setProblem({ text: NO_CONNECTION, kind: "chat" });
      if (answer) {
        if (!refused) addTurn({ role: "assistant", text: answer });
        note("assistant", answer, "answer");
      }
      if (request.current === controller) {
        request.current = null;
        setThinking(false);
      }
      afterwards?.();
    },
    [addTurn, interrupt, note, report, say],
  );

  /** Asks Claude without looking for a command in the text. */
  const ask = useCallback(
    (text: string, shown = text) => {
      note("user", shown, "question");
      return requestAnswer(text, shown);
    },
    [note, requestAnswer],
  );

  /** A finished sentence of the cook, spoken or typed. */
  const handle = useCallback(
    (text: string) => {
      // Written down first, because a command answers at once.
      const line = note("user", text, "command");
      if (current.current.onCommand(text)) return;
      const waiting = request.current && !request.current.signal.aborted;
      const murmur = (waiting || speaker.current?.speaking) && isFiller(text);
      line.outcome = murmur ? "ignored" : "question";
      if (!murmur) void requestAnswer(text, text);
    },
    [note, requestAnswer],
  );

  const disconnect = useCallback(() => {
    connection.current?.abort();
    listener.current = null;
    setHeard("");
  }, []);

  const stop = useCallback(() => {
    wanted.current = false;
    disconnect();
    setMicrophone("off");
  }, [disconnect]);

  /** Turns the microphone off by itself and says why. */
  const pause = useCallback(
    (text: string, silent = false) => {
      stop();
      setProblem({ text, kind: "voice", silent });
    },
    [stop],
  );

  const start = useCallback(() => {
    wanted.current = true;
    lastHeardAt.current = Date.now();
    startedAt.current = Date.now();
    setProblem(null);

    const connect = async (attempt: number, spareOnly = false) => {
      disconnect();
      const controller = new AbortController();
      connection.current = controller;
      const { signal } = controller;
      let openedAt = 0;
      // The current sentence began while the app was talking.
      let overlaps = false;
      setMicrophone("connecting");

      const fail = (cause?: unknown, over = false) => {
        if (signal.aborted) return;
        // A lost connection is restored only while the cook is here.
        if (document.visibilityState !== "visible") return pause(AWAY, true);
        if (Date.now() - startedAt.current >= SESSION_MS) {
          return pause(SESSION_OVER);
        }
        disconnect();
        if (cause instanceof HttpError && cause.status === 429) {
          return pause(cause.message);
        }
        const blocked = microphoneProblem(cause);
        const refused = cause instanceof HttpError;
        // A connection that held for a while starts counting anew.
        const stable = openedAt && Date.now() - openedAt > STABLE_MS;
        const next = stable ? 1 : attempt + 1;
        // Each new token costs a guest voice time. By itself it goes on only
        // after a session that ran to its end, or with a token not yet used.
        const unpaid = current.current.voice === "guest" && !over;
        const costly = unpaid && !hasSpare();
        if (blocked || refused || costly || next > RETRIES) {
          setMicrophone("error");
          if (blocked) setProblem({ text: blocked, kind: "voice" });
          else if (refused) report(cause, "chat");
          else {
            const text = costly ? DROPPED : NO_CONNECTION;
            setProblem({ text, kind: "voice" });
          }
          return;
        }
        setMicrophone("connecting");
        setTimeout(
          () => {
            if (wanted.current && connection.current === controller) {
              // The spare token may expire while this waits.
              void connect(next, unpaid);
            }
          },
          500 * 2 ** next,
        );
      };

      try {
        const handlers = {
          open: () => {
            openedAt = Date.now();
            setMicrophone("listening");
          },
          partial: (text: string) => {
            lastHeardAt.current = Date.now();
            overlaps ||= speaker.current?.echoing ?? false;
            // More words will tell whether it is the cook after all.
            if (overlaps && isEcho(text, speaker.current!.spoken, 1)) return;
            setHeard(text);
            const words = normalize(text).split(" ").length;
            if (words >= 2 && !isFiller(text)) interrupt();
          },
          final: (text: string) => {
            setHeard("");
            const echo =
              (overlaps || speaker.current?.echoing) &&
              isEcho(text, speaker.current!.spoken);
            overlaps = false;
            if (echo) note("user", text, "ignored");
            else handle(text);
          },
          closed: (over: boolean) => fail(undefined, over),
          lost: () => pause("The phone took the microphone. Tap it to talk."),
        };
        const opened = await listen(
          current.current.topic(),
          handlers,
          signal,
          spareOnly,
        );
        if (!signal.aborted) listener.current = opened;
      } catch (cause) {
        fail(cause);
      }
    };
    void connect(0);
  }, [disconnect, handle, interrupt, note, pause, report]);

  const close = useCallback(() => setOpen(false), []);
  const reopen = useCallback(() => setOpen(true), []);

  // The exchange recedes once everything is said, or read without sound.
  const answered = exchange?.answer.length ?? 0;
  useEffect(() => {
    if (!open || thinking || speaking || heard) return;
    const timeout = setTimeout(close, Math.max(5000, answered * 70));
    return () => clearTimeout(timeout);
  }, [open, thinking, speaking, heard, answered, close]);

  const active = microphone === "listening" || microphone === "connecting";
  useEffect(() => {
    if (!active) return;
    const check = setInterval(() => {
      if (Date.now() - lastHeardAt.current >= QUIET_MS) {
        pause("Microphone off after 5 quiet minutes. Tap it to talk.");
      } else if (Date.now() - startedAt.current >= SESSION_MS) {
        pause(SESSION_OVER);
      }
    }, 10_000);
    return () => clearInterval(check);
  }, [active, pause]);

  // The browser allows sound only after a tap, also after a reload.
  useEffect(() => {
    const unlock = () => getSpeaker().unlock();
    window.addEventListener("click", unlock, true);
    return () => window.removeEventListener("click", unlock, true);
  }, [getSpeaker]);

  // Nobody looks at the screen all the time, so a problem is heard as well.
  useEffect(() => {
    if (problem && !problem.silent) getSpeaker().alert();
  }, [problem, getSpeaker]);

  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden") void transcript.flush();
    };
    document.addEventListener("visibilitychange", flush);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      void transcript.flush();
    };
  }, [transcript]);

  // Nothing listens while the app is away.
  useEffect(() => {
    let hiddenAt = 0;
    let away: ReturnType<typeof setTimeout>;
    const leave = () => {
      if (wanted.current) pause(AWAY, true);
    };
    const change = () => {
      clearTimeout(away);
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        away = setTimeout(leave, AWAY_MS);
        return;
      }
      speaker.current?.unlock();
      // A frozen page runs no timers, so look again on return.
      if (hiddenAt && Date.now() - hiddenAt >= AWAY_MS) leave();
      hiddenAt = 0;
    };
    document.addEventListener("visibilitychange", change);
    return () => {
      clearTimeout(away);
      document.removeEventListener("visibilitychange", change);
    };
  }, [pause]);

  useEffect(
    () => () => {
      wanted.current = false;
      connection.current?.abort();
      listener.current = null;
      request.current?.abort();
      clearTimeout(quiet.current);
      speaker.current?.close();
      speaker.current = null;
    },
    [],
  );

  return {
    microphone,
    thinking,
    speaking,
    heard,
    exchange,
    open: open || heard !== "",
    problem,
    report,
    dismissProblem: useCallback(() => setProblem(null), []),
    start,
    stop,
    close,
    reopen,
    interrupt,
    handle,
    ask,
    tell,
    say,
    chime: useCallback(() => getSpeaker().chime(), [getSpeaker]),
  };
}

export type Conversation = ReturnType<typeof useConversation>;
