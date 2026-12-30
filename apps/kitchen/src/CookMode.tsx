import { sampleRecipe } from "@saucy-fork/backend/sampleRecipe";
import { useEffect, useRef, useState } from "react";
import { post } from "./voice/api";
import { isFiller, matchCommand, normalize } from "./voice/commands";
import { listen } from "./voice/listen";
import { Speaker } from "./voice/speaker";

type Turn = { role: "user" | "assistant"; text: string };
type Timer = { label: string; endsAt: number };
type Event =
  | { type: "text"; delta: string }
  | { type: "step"; index: number }
  | { type: "timer"; minutes: number; label: string }
  | { type: "note"; text: string }
  | { type: "error"; message: string }
  | { type: "done" };

export default function CookMode({ passcode }: { passcode: string }) {
  const [step, setStep] = useState(0);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [timers, setTimers] = useState<Timer[]>([]);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [latency, setLatency] = useState<number>();
  const [now, setNow] = useState(() => Date.now());

  // Voice callbacks outlive renders, so they read the latest values from refs.
  const state = useRef({ step: 0, turns: [] as Turn[], notes: [] as string[] });
  const speaker = useRef<Speaker>(null);
  const request = useRef<AbortController>(null);
  const stopListening = useRef<() => void>(null);

  const getSpeaker = () =>
    (speaker.current ??= new Speaker(passcode, setError));

  const showStep = (index: number) => {
    const last = sampleRecipe.steps.length - 1;
    state.current.step = Math.max(0, Math.min(last, index));
    setStep(state.current.step);
  };

  const addTurn = (turn: Turn) => {
    // The server rejects longer texts.
    const clipped = { ...turn, text: turn.text.slice(0, 2000) };
    state.current.turns = [...state.current.turns, clipped].slice(-20);
    setTurns(state.current.turns);
  };

  const interrupt = () => {
    request.current?.abort();
    speaker.current?.interrupt();
  };

  const ask = async (text: string) => {
    const startedAt = performance.now();
    const controller = new AbortController();
    request.current = controller;
    addTurn({ role: "user", text });

    let answer = "";
    let pending = "";
    let first = true;
    const speak = (sentence: string) => {
      if (first) setLatency(Math.round(performance.now() - startedAt));
      first = false;
      void getSpeaker().say(sentence);
    };

    try {
      const response = await post(
        "/chat",
        passcode,
        {
          history: state.current.turns,
          step: state.current.step,
          notes: state.current.notes,
        },
        controller.signal,
      );
      const reader = response
        .body!.pipeThrough(new TextDecoderStream())
        .getReader();
      let buffered = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const lines = (buffered + value).split("\n");
        buffered = lines.pop() ?? "";
        for (const line of lines) {
          const event = JSON.parse(line) as Event;
          if (event.type === "text") {
            answer += event.delta;
            pending += event.delta;
            // Speak each sentence as soon as it is complete.
            const end = /^(.*[.!?:])\s+/s.exec(pending);
            if (end) {
              speak(end[1]);
              pending = pending.slice(end[0].length);
            }
          } else if (event.type === "step") showStep(event.index);
          else if (event.type === "timer") {
            const endsAt = Date.now() + event.minutes * 60_000;
            setTimers((all) => [...all, { label: event.label, endsAt }]);
          } else if (event.type === "note") {
            const note = event.text.slice(0, 500);
            state.current.notes = [...state.current.notes, note].slice(-20);
            setNotes(state.current.notes);
          } else if (event.type === "error") setError(event.message);
        }
      }
      if (pending.trim()) speak(pending.trim());
    } catch (cause) {
      if (!controller.signal.aborted) setError(String(cause));
    }
    if (answer) addTurn({ role: "assistant", text: answer });
  };

  const handle = (text: string) => {
    setError("");
    const command = matchCommand(text);
    if (!command && getSpeaker().speaking && isFiller(text)) return;
    interrupt();
    if (!command) return void ask(text);
    if (command === "stop") return;
    if (command === "next") showStep(state.current.step + 1);
    if (command === "back") showStep(state.current.step - 1);
    void getSpeaker().say(sampleRecipe.steps[state.current.step]);
  };

  const stop = () => {
    stopListening.current?.();
    stopListening.current = null;
    setListening(false);
    setHeard("");
  };

  const start = async () => {
    setError("");
    getSpeaker().unlock();
    setListening(true);
    try {
      stopListening.current = await listen(passcode, {
        partial: (text) => {
          setHeard(text);
          const words = normalize(text).split(" ").length;
          if (words >= 2 && !isFiller(text)) interrupt();
        },
        final: (text) => {
          setHeard("");
          handle(text);
        },
        closed: () => {
          stop();
          setError("Listening stopped.");
        },
      });
    } catch (cause) {
      setListening(false);
      setError(String(cause));
    }
  };

  // Keep the screen on while cooking.
  useEffect(() => {
    if (!listening || !("wakeLock" in navigator)) return;
    const lock = navigator.wakeLock.request("screen").catch(() => null);
    return () => void lock.then((held) => held?.release());
  }, [listening]);

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(tick);
      stopListening.current?.();
      request.current?.abort();
      speaker.current?.close();
      speaker.current = null;
    };
  }, []);

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 p-6">
      <h1 className="text-xl font-bold">{sampleRecipe.title}</h1>
      <p className="text-sm opacity-70">
        Step {step + 1} of {sampleRecipe.steps.length}
      </p>
      <p className="text-3xl leading-snug">{sampleRecipe.steps[step]}</p>

      {timers.map((timer) => {
        const left = Math.max(0, Math.round((timer.endsAt - now) / 1000));
        return (
          <p key={timer.endsAt} className="text-2xl font-bold">
            {timer.label}:{" "}
            {left
              ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`
              : "done!"}
          </p>
        );
      })}

      <button
        className="rounded-full border-2 p-5 text-xl font-bold"
        onClick={() => (listening ? stop() : void start())}
      >
        {listening ? "Stop listening" : "Start hands-free"}
      </button>
      <p aria-live="polite" className="min-h-6 italic">
        {heard}
      </p>

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          getSpeaker().unlock();
          if (typed.trim()) handle(typed.trim());
          setTyped("");
        }}
      >
        <input
          className="min-w-0 flex-1 rounded border p-2"
          aria-label="Type instead"
          placeholder="Type instead…"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        <button className="rounded border px-4">Send</button>
      </form>

      {error && <p role="alert">{error}</p>}
      {latency !== undefined && (
        <p className="text-sm opacity-70">
          First sentence after {latency} ms (before speech synthesis)
        </p>
      )}
      {notes.length > 0 && <p>Notes: {notes.join(" · ")}</p>}
      {turns.map((turn, index) => (
        <p key={index} className={turn.role === "user" ? "font-bold" : ""}>
          {turn.text}
        </p>
      ))}
    </main>
  );
}
