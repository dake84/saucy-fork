const site = import.meta.env.VITE_CONVEX_SITE_URL as string;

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
  passcode: string,
  body?: unknown,
  signal?: AbortSignal,
  /** Finishes the request even when the page closes. */
  keepalive = false,
): Promise<Response> {
  const response = await fetch(site + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Passcode": passcode },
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
  passcode: string,
): Promise<string> {
  const response = await post(`/token?product=${product}`, passcode);
  return ((await response.json()) as { token: string }).token;
}
