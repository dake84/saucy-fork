import { LoginRequiredError } from "@workos-inc/authkit-react";

import { setVoiceLeft, voiceGranted } from "./allowance";

const site = import.meta.env.VITE_CONVEX_SITE_URL as string;

type TokenSource = () => Promise<string>;

let provide: (source: TokenSource) => void;
const tokenSource = new Promise<TokenSource>((resolve) => {
  provide = resolve;
});

/** Called once the login has loaded. Requests wait for it. */
export const provideTokens = (source: TokenSource) => provide(source);

async function accessToken(): Promise<string> {
  const getToken = await tokenSource;
  try {
    return await getToken();
  } catch (cause) {
    if (cause instanceof LoginRequiredError) {
      throw new HttpError(401, "Please sign in first.");
    }
    throw cause;
  }
}

/** Waiting for the login may take long, so that can be given up as well. */
const aborted = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason as Error), {
      once: true,
    });
  });

/** The backend answered, but with an error status. */
export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function post(
  path: string,
  /** Sent as JSON, a file as it is. */
  body?: unknown,
  signal?: AbortSignal,
  /** Finishes the request even when the page closes. */
  keepalive = false,
): Promise<Response> {
  signal?.throwIfAborted();
  const token = await (signal
    ? Promise.race([accessToken(), aborted(signal)])
    : accessToken());
  const response = await fetch(site + path, {
    method: "POST",
    headers: {
      "Content-Type":
        body instanceof Blob ? body.type : "application/json",
      Authorization: `Bearer ${token}`,
    },
    body:
      body === undefined || body instanceof Blob ? body : JSON.stringify(body),
    signal,
    keepalive,
  });
  if (!response.ok) {
    throw new HttpError(response.status, await response.text());
  }
  return response;
}

export const TOKEN_TIMEOUT_MS = 20_000;

type Token = {
  token: string;
  /** For a guest: how long this session may last. */
  seconds?: number;
  /** For a guest: how long the token still opens a session, in seconds. */
  expiresIn?: number;
};

export async function assemblyToken(
  product: "streaming" | "tts",
  signal: AbortSignal = AbortSignal.timeout(TOKEN_TIMEOUT_MS),
): Promise<Token> {
  const response = await post(
    `/token?product=${product}`,
    undefined,
    signal,
  ).catch((cause: unknown) => {
    const over = cause instanceof HttpError && cause.status === 429;
    if (over && product === "streaming") setVoiceLeft(0);
    throw cause;
  });
  const granted = (await response.json()) as Token & { left?: number };
  const { seconds, left } = granted;
  if (seconds !== undefined && left !== undefined) voiceGranted(seconds, left);
  return granted;
}
