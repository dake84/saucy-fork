/**
 * Reads the text of a web page through Firecrawl. Only text comes back: no
 * photo of the page is asked for, kept or passed on.
 */

import { postLink } from "./planning";

export type Page = { title: string; markdown: string };

const FIRECRAWL = "https://api.firecrawl.dev/v2/scrape";
/** How long Firecrawl gets for a page, and we a little longer for it. */
const TIMEOUT_MS = 45_000;
/** Bytes of Firecrawl's answer. A longer one is not read to the end. */
export const MAX_ANSWER_BYTES = 2 * 1024 * 1024;
/** Characters of a page that Claude reads. A recipe fits many times. */
const MAX_PAGE_LENGTH = 40_000;

/** Hops from a short link to its post, and how long each gets. */
const MAX_HOPS = 3;
const HOP_TIMEOUT_MS = 10_000;

/**
 * The post behind a short link, or null. Only short links of TikTok and
 * Instagram are ever called here, and where one points is only read: an
 * address elsewhere is not followed.
 */
export async function followShortLink(url: string): Promise<string | null> {
  let next = url;
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    let location: string | null;
    try {
      const response = await fetch(next, {
        redirect: "manual",
        signal: AbortSignal.timeout(HOP_TIMEOUT_MS),
      });
      location = response.headers.get("Location");
      await response.body?.cancel();
    } catch {
      return null;
    }
    if (!location || !URL.canParse(location, next)) return null;
    const link = postLink(new URL(location, next).href);
    if (!link) return null;
    if (link.kind === "post") return link.url;
    next = link.url;
  }
  return null;
}

/** The body as text, or null when it is longer than allowed. */
async function limitedText(response: Response): Promise<string | null> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_ANSWER_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/**
 * Without pictures and addresses, also those of the photos. A page is written
 * by strangers: no pattern may reach past its own opening character, or a page
 * full of them takes minutes, and a plain "<" is not a tag.
 */
const textOnly = (markdown: string) =>
  markdown
    // Cut first, with room for what is taken out.
    .slice(0, 4 * MAX_PAGE_LENGTH)
    .replace(/!\[[^[\]]*\]\((?:[^()]|\([^()]*\))*\)/g, "")
    .replace(/<\/?[a-z][^<>\n]*>/gi, "")
    .replace(/\]\((?:[^()]|\([^()]*\))*\)/g, "]")
    .replace(/\b(https?:|data:)[^\s)\]]+/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_PAGE_LENGTH);

/**
 * Statuses with which Firecrawl gives up on this one page: one it does not
 * take, may not open or could not load in time. Others mean the key, the
 * credits or Firecrawl itself.
 */
const PAGE_STATUSES = new Set([400, 403, 404, 408, 422]);
/** The codes of a 500 that mean the same: Firecrawl could not get the page. */
const PAGE_CODES = new Set([
  "SCRAPE_ALL_ENGINES_FAILED",
  "SCRAPE_DNS_RESOLUTION_ERROR",
  "SCRAPE_SITE_ERROR",
  "SCRAPE_SSL_ERROR",
  "SCRAPE_UNSUPPORTED_FILE_ERROR",
]);

async function isAboutPage(response: Response): Promise<boolean> {
  if (PAGE_STATUSES.has(response.status)) return true;
  if (response.status !== 500) return false;
  try {
    const body = JSON.parse((await limitedText(response)) ?? "") as {
      code?: unknown;
    };
    return PAGE_CODES.has(body.code as string);
  } catch {
    return false;
  }
}

/**
 * Null when there is no text to read there. Throws when Firecrawl itself
 * fails, without the link in the message, as errors are reported.
 */
export async function readPage(
  apiKey: string,
  url: string,
): Promise<Page | null> {
  const response = await fetch(FIRECRAWL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url,
      formats: ["markdown"],
      onlyMainContent: true,
      excludeTags: ["img", "picture", "video", "svg", "iframe"],
      removeBase64Images: true,
      // Neither reads pictures nor PDF files.
      parsers: [],
      storeInCache: false,
      timeout: TIMEOUT_MS,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS + 5000),
  });
  if (!response.ok) {
    if (await isAboutPage(response)) return null;
    throw new Error(`Firecrawl answered ${response.status}`);
  }
  const text = await limitedText(response);
  if (text === null) return null;
  const { success, data } = JSON.parse(text) as {
    success?: boolean;
    data?: {
      markdown?: unknown;
      metadata?: {
        title?: unknown;
        statusCode?: unknown;
        contentType?: unknown;
      };
    };
  };
  const { title, statusCode, contentType } = data?.metadata ?? {};
  if (!success || typeof data?.markdown !== "string") return null;
  if (typeof statusCode === "number" && statusCode >= 400) return null;
  if (typeof contentType === "string" && !/html|text\//i.test(contentType)) {
    return null;
  }
  const markdown = textOnly(data.markdown);
  if (!markdown) return null;
  return {
    title: typeof title === "string" ? title.slice(0, 300) : "",
    markdown,
  };
}
