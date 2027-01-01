import {
  languageExtra,
  voiceSettings,
  type Speech,
} from "@saucy-fork/backend/speech";
import { assemblyToken, post } from "./api";

const RATE = 24000;
// In seconds. The recognition hears the last words a little later, and its
// final text follows only after a pause.
const ECHO_DELAY = 0.7;
const FORGET_AFTER = 5;

/** Speaks sentences through AssemblyAI TTS and can be cut off at any time. */
export class Speaker {
  private audio = new AudioContext({ sampleRate: RATE });
  private socket?: Promise<WebSocket>;
  /** The language of `socket`, and which one it is of all that were opened. */
  private socketSpeech?: Speech;
  private opened = 0;
  private playing = new Set<AudioBufferSourceNode>();
  private playhead = 0;
  private cancelling = false;
  private generation = 0;
  /** A guest's sentences play in the order they were said. */
  private queue = Promise.resolve();
  private requests = new AbortController();
  private overHttp: boolean;

  private onError: (cause: unknown) => void;
  private onSpeaking: (milliseconds: number) => void;
  private speech: () => Speech;

  /** The sentences of late, to recognize an echo of them. */
  spoken = "";
  /** Something of `spoken` was heard, so silence means that it is over. */
  private sounded = false;

  constructor(
    onError: (cause: unknown) => void,
    /** Told how much speech is left whenever that changes. */
    onSpeaking: (milliseconds: number) => void,
    /** Asked for each sentence, as another recipe may be on screen by then. */
    speech: () => Speech,
    /** A guest gets no token, the server speaks each sentence for them. */
    overHttp = false,
  ) {
    this.overHttp = overHttp;
    this.onError = onError;
    this.onSpeaking = onSpeaking;
    this.speech = speech;
  }

  get speaking() {
    return this.playhead > this.audio.currentTime;
  }

  /** The microphone may still pick up what the app says. */
  get echoing() {
    return this.playhead + ECHO_DELAY > this.audio.currentTime;
  }

  /** Call from a click, or the browser allows no sound. */
  unlock() {
    // Waits for a tap if need be, and fails when closed before that.
    this.audio.resume().catch(() => {});
  }

  /** A timer is done: two short rising tones, next to any speech. */
  chime() {
    this.tones(880, 1175);
  }

  /** Something failed: two low falling tones. */
  alert() {
    this.tones(392, 262);
  }

  private tones(...frequencies: number[]) {
    // Without a tap the clock stands still, and all tones would pile up.
    if (this.audio.state !== "running") return;
    frequencies.forEach((frequency, index) => {
      const start = this.audio.currentTime + index * 0.2;
      const tone = this.audio.createOscillator();
      const volume = this.audio.createGain();
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(0.5, start + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
      tone.connect(volume).connect(this.audio.destination);
      tone.start(start);
      tone.stop(start + 0.5);
    });
  }

  async say(sentence: string) {
    const generation = this.generation;
    const silence = this.audio.currentTime - this.playhead;
    if (this.sounded && silence > FORGET_AFTER) {
      this.spoken = "";
      this.sounded = false;
    }
    this.spoken = `${this.spoken} ${sentence}`.slice(-4000);
    if (this.overHttp) return this.sayOverHttp(sentence);
    try {
      const socket = await this.connect();
      if (generation !== this.generation) return; // interrupted meanwhile
      socket.send(JSON.stringify({ type: "Generate", text: sentence + " " }));
      socket.send(JSON.stringify({ type: "Flush" }));
    } catch (error) {
      this.sounded = true; // never will be
      if (generation === this.generation) this.onError(error);
    }
  }

  private sayOverHttp(sentence: string) {
    const generation = this.generation;
    const { signal } = this.requests;
    const body = {
      text: sentence.slice(0, 2000),
      ...languageExtra(this.speech()),
    };
    const audio = post("/speak", body, signal)
      .then((response) => response.arrayBuffer())
      .then(
        (buffer) => ({ buffer }),
        (cause: unknown) => ({ cause }),
      );
    this.queue = this.queue.then(async () => {
      const result = await audio;
      if (generation !== this.generation) return;
      if ("buffer" in result) this.play(new Uint8Array(result.buffer));
      else {
        this.sounded = true; // never will be
        this.onError(result.cause);
      }
    });
    return this.queue;
  }

  interrupt() {
    this.generation++;
    this.requests.abort();
    this.requests = new AbortController();
    this.queue = Promise.resolve();
    this.playing.forEach((source) => source.stop());
    this.playing.clear();
    this.onSpeaking(0);
    this.playhead = Math.min(this.playhead, this.audio.currentTime);
    this.sounded = true;
    void this.socket?.then((socket) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      this.cancelling = true;
      socket.send(JSON.stringify({ type: "Cancel" }));
    });
  }

  close() {
    this.interrupt();
    void this.socket?.then((socket) => socket.close());
    void this.audio.close();
  }

  // The server closes idle sessions, so connect again whenever needed. A
  // session speaks one language, so another one needs a new session.
  private connect(): Promise<WebSocket> {
    const speech = this.speech();
    if (this.socket && this.socketSpeech !== speech) {
      void this.socket.then(
        (socket) => socket.close(),
        () => {},
      );
      this.socket = undefined;
      this.cancelling = false;
    }
    if (!this.socket) {
      this.socketSpeech = speech;
      const id = ++this.opened;
      this.socket = this.open(speech, id).catch((error: unknown) => {
        if (id === this.opened) this.socket = undefined;
        throw error;
      });
    }
    return this.socket;
  }

  private async open(speech: Speech, id: number): Promise<WebSocket> {
    const query = new URLSearchParams({
      ...voiceSettings(speech),
      sample_rate: String(RATE),
      encoding: "pcm_s16le",
      token: (await assemblyToken("tts")).token,
    });
    const socket = new WebSocket(`wss://tts.us.assemblyai.com/v1/ws?${query}`);
    return new Promise((resolve, reject) => {
      socket.onmessage = (event) => {
        // Of a session that another one has replaced.
        if (id !== this.opened) return;
        const message = JSON.parse(event.data as string) as {
          type: string;
          audio?: string;
          error?: string;
        };
        if (message.type === "Begin") resolve(socket);
        if (message.type === "Cancelled") this.cancelling = false;
        if (message.type === "Audio" && message.audio && !this.cancelling) {
          this.play(
            Uint8Array.from(atob(message.audio), (c) => c.charCodeAt(0)),
          );
        }
        if (message.type === "Error") {
          this.onError(new Error(message.error ?? "Speech output failed"));
        }
      };
      socket.onclose = () => {
        if (id === this.opened) {
          this.socket = undefined;
          this.cancelling = false;
        }
        reject(new Error("Speech output closed"));
      };
    });
  }

  private play(bytes: Uint8Array<ArrayBuffer>) {
    const pcm = new Int16Array(bytes.buffer, 0, bytes.length >> 1);
    if (pcm.length === 0) return;
    const buffer = this.audio.createBuffer(1, pcm.length, RATE);
    buffer.getChannelData(0).set(Float32Array.from(pcm, (s) => s / 0x8000));
    const source = this.audio.createBufferSource();
    source.buffer = buffer;
    source.connect(this.audio.destination);
    source.onended = () => this.playing.delete(source);
    this.playhead = Math.max(this.playhead, this.audio.currentTime);
    source.start(this.playhead);
    this.playhead += buffer.duration;
    this.sounded = true;
    this.playing.add(source);
    this.onSpeaking((this.playhead - this.audio.currentTime) * 1000);
  }
}
