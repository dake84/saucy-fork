import { LoginRequiredError } from "@workos-inc/authkit-react";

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
  body?: unknown,
  signal?: AbortSignal,
  /** Finishes the request even when the page closes. */
  keepalive = false,
): Promise<Response> {
  const token = await accessToken();
  signal?.throwIfAborted();
  const response = await fetch(site + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    keepalive,
  });
  if (!response.ok) {
    throw new HttpError(response.status, await response.text());
  }
  return response;
}

export async function assemblyToken(
  product: "streaming" | "tts",
): Promise<string> {
  const response = await post(`/token?product=${product}`);
  return ((await response.json()) as { token: string }).token;
}
