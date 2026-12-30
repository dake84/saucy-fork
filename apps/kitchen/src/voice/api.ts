const site = import.meta.env.VITE_CONVEX_SITE_URL as string;

export async function post(
  path: string,
  passcode: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  const response = await fetch(site + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Passcode": passcode },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  if (!response.ok) throw new Error(await response.text());
  return response;
}

export async function assemblyToken(
  product: "streaming" | "tts",
  passcode: string,
): Promise<string> {
  const response = await post(`/token?product=${product}`, passcode);
  return ((await response.json()) as { token: string }).token;
}
