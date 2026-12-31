import { assemblyToken, TOKEN_TIMEOUT_MS } from "./api";

type Handlers = {
  open: () => void;
  partial: (text: string) => void;
  final: (text: string) => void;
  closed: () => void;
  /** The phone took the microphone away, for example for a call. */
  lost: () => void;
};

/** What helps to recognize the words: a situation and names that will come up. */
export type Topic = { prompt: string; keyterms: string[] };

export type Listener = {
  /** Tells what the app just said, so a short answer to it is understood. */
  said: (text: string) => void;
};

/** Streams the microphone to AssemblyAI until the signal ends it. */
export async function listen(
  topic: Topic,
  handlers: Handlers,
  signal: AbortSignal,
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

  const stop = () => {
    on.partial = on.final = on.open = on.closed = on.lost = () => {};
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
    const token = await assemblyToken(
      "streaming",
      AbortSignal.any([signal, AbortSignal.timeout(TOKEN_TIMEOUT_MS)]),
    );
    signal.throwIfAborted();
    const query = new URLSearchParams({
      sample_rate: "16000",
      // The server ends a session whose page froze and sends nothing.
      inactivity_timeout: "30",
      speech_model: "assemblyai-stt-3-7-realtime-agent",
      // A preference, other languages still get through.
      language_codes: JSON.stringify(["de"]),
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
    socket.onopen = () => on.open();
    socket.onclose = () => on.closed();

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
