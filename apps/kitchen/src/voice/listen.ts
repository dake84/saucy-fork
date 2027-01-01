import { recognitionLanguages, type Speech } from "@saucy-fork/backend/speech";
import { assemblyToken, TOKEN_TIMEOUT_MS } from "./api";

type Handlers = {
  open: () => void;
  partial: (text: string) => void;
  final: (text: string) => void;
  /** `over` for a guest's session that lasted as long as it may. */
  closed: (over: boolean) => void;
  /** The phone took the microphone away, for example for a call. */
  lost: () => void;
};

/** What helps to recognize the words: a situation and names that will come up. */
export type Topic = {
  prompt: string;
  keyterms: string[];
  /** The language to expect first. */
  speech: Speech;
};

export type Listener = {
  /** Tells what the app just said, so a short answer to it is understood. */
  said: (text: string) => void;
};

/** A guest's token that has opened no session yet. It was counted already. */
let spare: { token: string; seconds: number; until: number } | null = null;

export const hasSpare = () => spare !== null && Date.now() < spare.until;

async function sessionToken(signal: AbortSignal, spareOnly: boolean) {
  if (hasSpare()) return spare!;
  if (spareOnly) throw new Error("The spare token has expired");
  const granted = await assemblyToken("streaming", signal);
  const { token, seconds, expiresIn } = granted;
  // A second early, as the token was made before it arrived.
  spare =
    seconds && expiresIn
      ? { token, seconds, until: Date.now() + (expiresIn - 1) * 1000 }
      : null;
  return granted;
}

/** Streams the microphone to AssemblyAI until the signal ends it. */
export async function listen(
  topic: Topic,
  handlers: Handlers,
  signal: AbortSignal,
  /** Opens with a token already counted, or not at all. */
  spareOnly = false,
): Promise<Listener> {
  const on = { ...handlers };
  const microphone = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
  });
  if (signal.aborted) {
    microphone.getTracks().forEach((track) => track.stop());
    throw signal.reason;
  }
  const audio = new AudioContext({ sampleRate: 16000 });
  let socket: WebSocket | undefined;
  let sessionEnd: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    on.partial = on.final = on.open = on.closed = on.lost = () => {};
    clearTimeout(sessionEnd);
    microphone.getTracks().forEach((track) => track.stop());
    if (audio.state !== "closed") void audio.close();
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "Terminate" })); // stops billing
    }
    socket?.close();
  };

  // Also while it still connects: "Mic off" has to be true at once.
  signal.addEventListener("abort", stop, { once: true });
  microphone.getAudioTracks()[0].onended = () => on.lost();

  try {
    await audio.audioWorklet.addModule(
      `${import.meta.env.BASE_URL}pcm-worklet.js`,
    );
    const { token, seconds } = await sessionToken(
      AbortSignal.any([signal, AbortSignal.timeout(TOKEN_TIMEOUT_MS)]),
      spareOnly,
    );
    signal.throwIfAborted();
    const query = new URLSearchParams({
      sample_rate: "16000",
      // The server ends a session whose page froze and sends nothing.
      inactivity_timeout: "30",
      speech_model: "assemblyai-stt-3-7-realtime-agent",
      // A preference, other languages still get through.
      language_codes: recognitionLanguages(topic.speech),
      // No `voice_focus`: with extractor hood noise it understood less.
      prompt: topic.prompt.slice(0, 1750),
      keyterms_prompt: JSON.stringify(
        [...new Set(topic.keyterms)]
          .filter((term) => term.length <= 50)
          .slice(0, 100),
      ),
      token,
    });
    socket = new WebSocket(`wss://streaming.assemblyai.com/v3/ws?${query}`);
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data as string) as {
        type: string;
        transcript?: string;
        end_of_turn?: boolean;
      };
      if (message.type !== "Turn" || !message.transcript) return;
      (message.end_of_turn ? on.final : on.partial)(message.transcript);
    };
    let over = false;
    socket.onopen = () => {
      spare = null;
      on.open();
      if (seconds === undefined) return;
      // A guest's session is over. What was said last is still delivered, and
      // a new session starts if there is time left.
      sessionEnd = setTimeout(() => {
        over = true;
        socket?.send(JSON.stringify({ type: "Terminate" }));
      }, seconds * 1000);
    };
    socket.onclose = (event) => {
      clearTimeout(sessionEnd);
      // 3008: the server ended the session at its limit, before our timer.
      on.closed(over || event.code === 3008);
    };

    const worklet = new AudioWorkletNode(audio, "pcm-worklet");
    worklet.port.onmessage = (event) => {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(event.data as ArrayBuffer);
      }
    };
    audio.createMediaStreamSource(microphone).connect(worklet);
  } catch (error) {
    if (!signal.aborted) stop();
    throw error;
  }
  return {
    said: (text) => {
      if (socket?.readyState !== WebSocket.OPEN) return;
      socket.send(
        JSON.stringify({
          type: "UpdateConfiguration",
          agent_context: text.slice(-1750),
        }),
      );
    },
  };
}
