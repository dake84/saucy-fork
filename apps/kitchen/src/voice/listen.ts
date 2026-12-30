import { assemblyToken } from "./api";

type Handlers = {
  partial: (text: string) => void;
  final: (text: string) => void;
  closed: () => void;
};

/** Streams the microphone to AssemblyAI until the returned stop() is called. */
export async function listen(passcode: string, on: Handlers) {
  const microphone = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
  });
  const audio = new AudioContext({ sampleRate: 16000 });
  let socket: WebSocket | undefined;

  const stop = () => {
    on.closed = () => {};
    microphone.getTracks().forEach((track) => track.stop());
    if (audio.state !== "closed") void audio.close();
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "Terminate" })); // stops billing
    }
    socket?.close();
  };

  try {
    await audio.audioWorklet.addModule("/pcm-worklet.js");
    const token = await assemblyToken("streaming", passcode);
    const query = new URLSearchParams({
      sample_rate: "16000",
      speech_model: "assemblyai-stt-3-7-realtime-agent",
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
    socket.onclose = () => on.closed();

    const worklet = new AudioWorkletNode(audio, "pcm-worklet");
    worklet.port.onmessage = (event) => {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(event.data as ArrayBuffer);
      }
    };
    audio.createMediaStreamSource(microphone).connect(worklet);
  } catch (error) {
    stop();
    throw error;
  }
  return stop;
}
