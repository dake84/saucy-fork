import type {
  TranscriptLine,
  TranscriptRequest,
} from "@saucy-fork/backend/cooking";
import { HttpError, post } from "./api";

const COLLECT_MS = 4000;
const RETRY_MS = 15_000;
const PER_REQUEST = 50;
const MAX_WAITING = 300;

/** Sends what was said to the backend. Cooking never waits for it. */
export class Transcript {
  private waiting: { sessionId: string; line: TranscriptLine }[] = [];
  private timeout?: ReturnType<typeof setTimeout>;
  private sending = false;
  private lastAt = 0;
  private passcode: string;

  constructor(passcode: string) {
    this.passcode = passcode;
  }

  /** The returned line may still be changed right after the call. */
  add(
    sessionId: string,
    role: TranscriptLine["role"],
    text: string,
    outcome: TranscriptLine["outcome"],
  ): TranscriptLine {
    // The time identifies a line, so no two may share it.
    this.lastAt = Math.max(Date.now(), this.lastAt + 1);
    const line = { at: this.lastAt, role, text: text.slice(0, 2000), outcome };
    if (line.text.trim()) {
      this.waiting = [...this.waiting, { sessionId, line }].slice(-MAX_WAITING);
      this.schedule(COLLECT_MS);
    }
    return line;
  }

  /** Sends now, also while the page is being closed. */
  async flush() {
    if (this.sending || this.waiting.length === 0) return;
    clearTimeout(this.timeout);
    this.timeout = undefined;
    this.sending = true;
    const { sessionId } = this.waiting[0];
    const batch = this.waiting
      .filter((entry) => entry.sessionId === sessionId)
      .slice(0, PER_REQUEST);
    const body: TranscriptRequest = {
      sessionId,
      lines: batch.map(({ line }) => line),
    };
    let done = true;
    try {
      await post("/transcript", this.passcode, body, undefined, true);
    } catch (cause) {
      // What the backend refuses once, it refuses again.
      done = cause instanceof HttpError && cause.status < 500;
    }
    this.sending = false;
    if (done) {
      this.waiting = this.waiting.filter((entry) => !batch.includes(entry));
    }
    if (this.waiting.length) this.schedule(done ? 0 : RETRY_MS);
  }

  private schedule(milliseconds: number) {
    this.timeout ??= setTimeout(() => {
      this.timeout = undefined;
      void this.flush();
    }, milliseconds);
  }
}
