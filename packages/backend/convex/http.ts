import { httpRouter } from "convex/server";
import type { Infer } from "convex/values";
import { isOwner, isPremium } from "./accounts";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  env,
  httpAction as convexHttpAction,
  type ActionCtx,
} from "./_generated/server";
import { cookReply } from "./cook";
import {
  GUEST_TOKEN_SECONDS,
  VOICE_SESSION_SECONDS,
  type DemoKind,
} from "./demoLimits";
import {
  isTexts,
  parseChange,
  parseRecipe,
  type ChatRequest,
  type ChatTurn,
  type CookEvent,
  type FinishRequest,
  type TranscriptLine,
  type TranscriptRequest,
} from "./cooking";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_SOURCE_IMAGE_BYTES,
  parseProductPhotoInput,
} from "./dishPhotoPrompt";
import { kitchenLimiter, type PaidService } from "./kitchenLimits";
import { followShortLink, readPage } from "./link";
import { Refusal, REFUSAL_SENTENCE, type Caller } from "./model";
import { reportError } from "./monitoring";
import {
  adaptIdeas,
  Copied,
  findDirections,
  importRecipe,
  isRecipePage,
  isRecipePost,
  readHousehold,
  readPhoto,
  refine,
  rewritePage,
  suggest,
} from "./plan";
import {
  MAX_DISH_PHOTO_BYTES,
  englishOf,
  parseDirectionsRequest,
  nothingRead,
  parseHousehold,
  parseLinkRequest,
  postLink,
  parsePhoto,
  parseReading,
  parseRefineRequest,
  parseSuggestion,
  parseSuggestRequest,
  parseTalk,
  ABOUT_LENGTH,
  type Household,
  type ImportAnswer,
} from "./planning";
import { isSpeech, LINES, voiceSettings } from "./speech";
import type { writeKindValidator } from "./schema";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const fail = (status: number, message: string) =>
  new Response(message, { status, headers: cors });

/** An HTTP action that tells Sentry about what it does not catch itself. */
const httpAction = (
  handler: (ctx: ActionCtx, request: Request) => Promise<Response>,
) =>
  convexHttpAction(async (ctx, request) => {
    try {
      return await handler(ctx, request);
    } catch (error) {
      await report(error, request);
      throw error;
    }
  });

const report = (error: unknown, request: Request) =>
  reportError(error, `http:${new URL(request.url).pathname}`);

/** A guest has used up what the demo gives in a day. */
class LimitReached extends Error {}

/** The answer when a call to Claude brought nothing. */
async function failedCall(
  error: unknown,
  request: Request,
  /** Says in which language a refusal is to be worded. */
  body?: unknown,
): Promise<Response> {
  if (error instanceof Refusal) {
    const { language } = englishOf(body);
    return fail(422, language ? LINES[language].refusal : REFUSAL_SENTENCE);
  }
  if (error instanceof LimitReached) return fail(429, error.message);
  console.error(error);
  await report(error, request);
  return fail(502, "Claude is not reachable right now.");
}

/** Who asks. Everyone with an account but the owner is a guest. */
type Cook = { userId: string; owner: boolean };

async function signedIn(ctx: ActionCtx): Promise<Cook | Response> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return fail(401, "Please sign in first.");
  return { userId: identity.subject, owner: isOwner(identity.subject) };
}

/** Keeps the caller's IP address. Every route that writes calls it. */
const recordWrite = async (
  ctx: ActionCtx,
  kind: Infer<typeof writeKindValidator>,
) => {
  await ctx.runMutation(internal.writeAddresses.record, { kind });
};

/** The owner's own limits, in kitchenLimits.ts. */
async function ownerLimit(
  ctx: ActionCtx,
  paid: PaidService,
): Promise<Response | null> {
  const use = await kitchenLimiter.limit(ctx, paid);
  if (use.ok) {
    await recordWrite(ctx, "usage");
    return null;
  }
  const minutes = Math.max(1, Math.ceil(use.retryAfter / 60_000));
  return fail(429, `Too many requests. Try again in ${minutes} min.`);
}

/**
 * Lets in everyone with an account, for what a guest may use as well. The
 * owner's requests count against their limits here. A guest's use is counted
 * where it is paid for.
 */
async function admit(
  ctx: ActionCtx,
  paid: PaidService,
): Promise<Cook | Response> {
  const cook = await signedIn(ctx);
  if (cook instanceof Response || !cook.owner) return cook;
  return (await ownerLimit(ctx, paid)) ?? cook;
}

/**
 * For what only the owner may do: private data, and everything that writes.
 * Returns an error response unless the owner sent the request and is within the
 * limits. Name the paid service that the request is going to use.
 */
async function guard(
  ctx: ActionCtx,
  paid?: PaidService,
): Promise<Response | null> {
  const cook = await signedIn(ctx);
  if (cook instanceof Response) return cook;
  // Anyone can have an account, so being signed in is not enough.
  if (!cook.owner) return fail(403, "This kitchen belongs to someone else.");
  return paid ? await ownerLimit(ctx, paid) : null;
}

const used: Record<DemoKind, string> = {
  voice: "voice time is used up",
  speech: "spoken answers are used up",
  claude: "AI requests are used up",
  link: "link imports are used up",
};

/** "in 5 h 12 min", rounded up. */
function wait(milliseconds: number) {
  const minutes = Math.max(1, Math.ceil(milliseconds / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

/** Counts what a guest is about to use. Throws when there is not enough left. */
async function spend(
  ctx: ActionCtx,
  userId: string,
  kind: DemoKind,
  amount: number,
): Promise<number> {
  const use = await ctx.runMutation(internal.demo.spend, {
    userId,
    kind,
    amount,
  });
  if (use.ok) return use.left;
  const whose = use.everyone ? "The demo's" : "Your";
  throw new LimitReached(
    `${whose} ${used[kind]} for today. More in ${wait(use.retryAfter)}.`,
  );
}

/** Each request to Claude of a guest counts, also a second attempt. */
const claudeFor = (ctx: ActionCtx, cook: Cook, apiKey: string): Caller => ({
  apiKey,
  ...(!cook.owner && {
    beforeCall: async () => {
      await spend(ctx, cook.userId, "claude", 1);
    },
  }),
});

/**
 * Tells the app who the visitor is: 204 for the owner, and for a guest what is
 * left of today.
 */
const access = httpAction(async (ctx) => {
  const cook = await signedIn(ctx);
  if (cook instanceof Response) return cook;
  if (cook.owner) return new Response(null, { status: 204, headers: cors });
  const left = await ctx.runQuery(internal.demo.voiceLeft, {
    userId: cook.userId,
  });
  return Response.json({ left }, { headers: cors });
});

/** Everything an AssemblyAI token can open. */
const PRODUCTS = [
  "streaming",
  "tts",
  "speech_to_speech",
  "llm_gateway",
  "sync",
  "dictation",
];

/**
 * A token opens whatever the account can, unless each other product is turned
 * off by name.
 */
const onlyFor = (product: string) =>
  Object.fromEntries(
    PRODUCTS.filter((other) => other !== product).map((other) => [
      other,
      { enabled: false },
    ]),
  );

/** Short-lived AssemblyAI token, so the API key never reaches the browser. */
const token = httpAction(async (ctx, request) => {
  const product = new URL(request.url).searchParams.get("product");
  if (product !== "streaming" && product !== "tts") {
    return fail(400, "Unknown product");
  }
  const cook = await admit(ctx, product);
  if (cook instanceof Response) return cook;
  if (!cook.owner && product === "tts") {
    // A token could speak any amount of text, so guests use /speak.
    return fail(403, "Guests get no speech token.");
  }
  const key = env.ASSEMBLYAI_API_KEY;
  if (!key) return fail(503, "ASSEMBLYAI_API_KEY is not set");
  let left: number | undefined;
  if (!cook.owner) {
    try {
      left = await spend(ctx, cook.userId, "voice", VOICE_SESSION_SECONDS);
    } catch (error) {
      return failedCall(error, request);
    }
  }
  const host = product === "tts" ? "token.us" : "token";
  const response = await fetch(`https://${host}.assemblyai.com/v1/token`, {
    method: "POST",
    headers: { Authorization: key, "Content-Type": "application/json" },
    body: JSON.stringify({
      product,
      expires_in_seconds: cook.owner ? 60 : GUEST_TOKEN_SECONDS,
      ...(product === "streaming" && {
        max_session_duration_seconds: cook.owner ? 3600 : VOICE_SESSION_SECONDS,
      }),
      access: onlyFor(product),
    }),
  });
  if (!response.ok) {
    const problem = new Error(`AssemblyAI answered ${response.status}`);
    await report(problem, request);
    return fail(502, `AssemblyAI: ${response.status}`);
  }
  const { token } = (await response.json()) as { token: string };
  return Response.json(
    cook.owner
      ? { token }
      : {
          token,
          seconds: VOICE_SESSION_SECONDS,
          expiresIn: GUEST_TOKEN_SECONDS,
          left,
        },
    { headers: cors },
  );
});

/** The most AssemblyAI takes at once. A recipe step is shorter. */
const MAX_SPOKEN = 2000;

/**
 * Speaks one piece of text for a guest, as raw 16 bit PCM at 24 kHz. The text
 * passes through here, so its length is counted before it is paid for. Without
 * a language it is spoken as German.
 */
const speak = httpAction(async (ctx, request) => {
  const cook = await signedIn(ctx);
  if (cook instanceof Response) return cook;
  if (cook.owner) return fail(403, "The owner speaks over the speech socket.");
  const key = env.ASSEMBLYAI_API_KEY;
  if (!key) return fail(503, "ASSEMBLYAI_API_KEY is not set");
  const body = (await request.json().catch(() => null)) as {
    text?: unknown;
    language?: unknown;
  } | null;
  const text = body?.text;
  const language = body?.language === undefined ? "german" : body.language;
  if (
    typeof text !== "string" ||
    !text.trim() ||
    text.length > MAX_SPOKEN ||
    !isSpeech(language)
  ) {
    return fail(400, "Invalid request");
  }
  try {
    await spend(ctx, cook.userId, "speech", text.length);
  } catch (error) {
    return failedCall(error, request);
  }
  const response = await fetch("https://tts.us.assemblyai.com/v1/speech", {
    method: "POST",
    headers: { Authorization: key, "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      ...voiceSettings(language),
      sample_rate: 24000,
      encoding: "pcm_s16le",
    }),
  });
  if (!response.ok) {
    const problem = new Error(`AssemblyAI answered ${response.status}`);
    await report(problem, request);
    return fail(502, `AssemblyAI: ${response.status}`);
  }
  return new Response(response.body, {
    headers: { ...cors, "Content-Type": "application/octet-stream" },
  });
});

const isTurn = (turn: ChatTurn | null) =>
  (turn?.role === "user" || turn?.role === "assistant") &&
  typeof turn.text === "string" &&
  turn.text.length > 0 &&
  turn.text.length <= 2000;

const isTimer = (timer: ChatRequest["timers"][number] | null) =>
  typeof timer?.label === "string" &&
  timer.label.length <= 40 &&
  Number.isInteger(timer.secondsLeft);

function parseChatRequest(body: unknown): ChatRequest | null {
  const b = (body ?? {}) as Record<string, unknown>;
  const { history, phase, step, notes, changed, timers } = b;
  if (!Array.isArray(history) || history.length > 40) return null;
  if (!history.every(isTurn)) return null;
  if ((history.at(-1) as ChatTurn | undefined)?.role !== "user") return null;
  if (phase !== "cooking" && phase !== "closing") return null;
  const recipe = parseRecipe(b.recipe);
  if (!recipe) return null;
  if (!Number.isInteger(step) || !recipe.steps[step as number]) return null;
  if (!isTexts(notes, 20, 500) || typeof changed !== "boolean") return null;
  if (!Array.isArray(timers) || timers.length > 20) return null;
  if (!timers.every(isTimer)) return null;
  const proposal = b.proposal === null ? null : parseChange(b.proposal, recipe);
  if (typeof proposal === "string") return null;
  return {
    history: history as ChatTurn[],
    phase,
    step: step as number,
    notes: notes,
    recipe,
    changed,
    proposal,
    timers: timers as ChatRequest["timers"],
    ...englishOf(b),
  };
}

const isSessionId = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{8,64}$/.test(value);

const isRecipeId = (value: unknown): value is string =>
  typeof value === "string" && /^\w{1,64}$/.test(value);

const outcomes = ["command", "question", "ignored", "answer"];

const isLine = (line: TranscriptLine | null) =>
  Number.isSafeInteger(line?.at) &&
  isTurn(line) &&
  outcomes.includes(line!.outcome);

function parseTranscriptRequest(body: unknown): TranscriptRequest | null {
  const { sessionId, lines } = (body ?? {}) as Record<string, unknown>;
  if (!isSessionId(sessionId)) return null;
  if (!Array.isArray(lines) || lines.length > 50) return null;
  if (!lines.every(isLine)) return null;
  return {
    sessionId,
    lines: (lines as TranscriptLine[]).map(({ at, role, text, outcome }) => ({
      at,
      role,
      text,
      outcome,
    })),
  };
}

function parseFinishRequest(body: unknown): FinishRequest | null {
  const b = (body ?? {}) as Record<string, unknown>;
  const { sessionId, recipeId, notes } = b;
  if (!isSessionId(sessionId)) return null;
  if (recipeId !== null && !isRecipeId(recipeId)) return null;
  if (!isTexts(notes, 20, 500)) return null;
  const recipe = parseRecipe(b.recipe);
  const draft = b.draft === null ? null : parseRecipe(b.draft);
  if (!recipe || (b.draft !== null && !draft)) return null;
  return { sessionId, recipeId, recipe, notes, draft };
}

/** One request that was counted before, so that `ask` does not count it again. */
async function countedClaude(
  ctx: ActionCtx,
  cook: Cook,
  apiKey: string,
): Promise<Caller> {
  const claude = claudeFor(ctx, cook, apiKey);
  await claude.beforeCall?.();
  let counted = true;
  return {
    apiKey,
    beforeCall: async () => {
      if (!counted) await claude.beforeCall?.();
      counted = false;
    },
  };
}

/** Streams Claude's answer as one JSON event per line. */
const chat = httpAction(async (ctx, request) => {
  const cook = await admit(ctx, "chat");
  if (cook instanceof Response) return cook;
  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) return fail(503, "ANTHROPIC_API_KEY is not set");
  const chatRequest = parseChatRequest(await request.json().catch(() => null));
  if (!chatRequest) return fail(400, "Invalid request");

  // The first call is counted here, so a used up limit is a plain 429.
  let counting: Caller;
  try {
    counting = await countedClaude(ctx, cook, apiKey);
  } catch (error) {
    return failedCall(error, request);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: CookEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          // The cook interrupted and the browser closed the stream.
        }
      };
      try {
        await cookReply(counting, chatRequest, emit);
        emit({ type: "done" });
      } catch (error) {
        if (error instanceof LimitReached) {
          emit({ type: "error", message: error.message, limit: true });
        } else {
          console.error(error);
          emit({
            type: "error",
            message: "Claude is not reachable right now.",
          });
          await report(error, request);
        }
      }
      try {
        controller.close();
      } catch {
        // Already closed by the client.
      }
    },
  });
  return new Response(stream, {
    headers: { ...cors, "Content-Type": "application/x-ndjson" },
  });
});

/** Returns a recipe to cook. A guest gets published ones only. */
const recipe = httpAction(async (ctx, request) => {
  const cook = await signedIn(ctx);
  if (cook instanceof Response) return cook;
  const body = (await request.json().catch(() => null)) as {
    recipeId?: unknown;
  } | null;
  if (!isRecipeId(body?.recipeId)) return fail(400, "Invalid request");
  const found = await ctx.runQuery(internal.recipes.load, {
    recipeId: body.recipeId,
    publicOnly: !cook.owner,
  });
  if (!found) return fail(404, "There is no such recipe");
  return Response.json(found, { headers: cors });
});

/** Stores the result of a cooking: the version, the notes and a new recipe. */
const finish = httpAction(async (ctx, request) => {
  const denied = await guard(ctx);
  if (denied) return denied;
  const body = parseFinishRequest(await request.json().catch(() => null));
  if (!body) return fail(400, "Invalid request");
  await recordWrite(ctx, "cooking");
  const recipeId = await ctx.runMutation(internal.cookings.record, body);
  return Response.json({ recipeId }, { headers: cors });
});

/** Stores what was said, so misheard sentences can be looked up. */
const transcript = httpAction(async (ctx, request) => {
  const denied = await guard(ctx);
  if (denied) return denied;
  const body = parseTranscriptRequest(await request.json().catch(() => null));
  if (!body) return fail(400, "Invalid request");
  await recordWrite(ctx, "cooking");
  await ctx.runMutation(internal.transcripts.add, body);
  return Response.json({}, { headers: cors });
});

/**
 * Lists the dishes with the notes from last time. A guest gets the published
 * ones, without notes or history.
 */
const dishes = httpAction(async (ctx) => {
  const cook = await signedIn(ctx);
  if (cook instanceof Response) return cook;
  const shown = await ctx.runQuery(internal.kitchen.dishes, {
    publicOnly: !cook.owner,
  });
  return Response.json(shown, { headers: cors });
});

/** Puts a suggestion into the cookbook, after the cook's yes. */
const save = httpAction(async (ctx, request) => {
  const denied = await guard(ctx);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as {
    talk?: unknown;
  } | null;
  const suggestion = parseSuggestion(body);
  const talk = parseTalk(body?.talk);
  if (!suggestion || !talk) return fail(400, "Invalid request");
  const { recipe, minutes, sourceUrl } = suggestion;
  await recordWrite(ctx, "recipe");
  const recipeId = await ctx.runMutation(internal.kitchen.saveRecipe, {
    recipe,
    minutes,
    talk,
    sourceUrl,
  });
  return Response.json({ recipeId }, { headers: cors });
});

const readRecipeId = async (request: Request) => {
  const body = (await request.json().catch(() => null)) as {
    recipeId?: unknown;
  } | null;
  return isRecipeId(body?.recipeId) ? body.recipeId : null;
};

/**
 * A guest's settings, which their browser keeps and sends along. The owner's
 * are never used for a guest.
 */
function parseGuestHousehold(body: unknown): Household | null {
  const { about, reading } =
    ((body as { household?: unknown } | null)?.household as
      Record<string, unknown> | undefined) ?? {};
  if (typeof about !== "string" || about.length > ABOUT_LENGTH) return null;
  return {
    about,
    reading: parseReading(reading) ?? nothingRead,
    showName: false,
  };
}

const householdOf = async (
  ctx: ActionCtx,
  cook: Cook,
  body: unknown,
): Promise<Household | null> =>
  cook.owner
    ? await ctx.runQuery(internal.household.get, {})
    : parseGuestHousehold(body);

/**
 * A recipe as a suggestion to change, with wishes to tap. The owner names one of
 * theirs. A guest names a published one, or sends one that their browser keeps,
 * or both: the translation they read and the recipe it belongs to.
 */
const adapt = httpAction(async (ctx, request) => {
  const cook = await admit(ctx, "chat");
  if (cook instanceof Response) return cook;
  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) return fail(503, "ANTHROPIC_API_KEY is not set");
  const body = (await request.json().catch(() => null)) as {
    recipeId?: unknown;
    recipe?: unknown;
  } | null;
  const sent = cook.owner ? null : parseRecipe(body?.recipe);
  const recipeId = body?.recipeId;
  if (!sent && !isRecipeId(recipeId)) return fail(400, "Invalid request");
  const stored = isRecipeId(recipeId)
    ? await ctx.runQuery(internal.kitchen.toAdapt, {
        recipeId,
        publicOnly: !cook.owner,
      })
    : null;
  // A guest who reads a translation sends it along. The time stays the stored one.
  const found = sent
    ? { recipe: sent, minutes: stored?.minutes ?? null }
    : stored;
  if (!found) return fail(404, "There is no such recipe");
  try {
    const { minutes, ideas } = await adaptIdeas(
      claudeFor(ctx, cook, apiKey),
      found.recipe,
      await householdOf(ctx, cook, body),
    );
    return Response.json(
      { recipe: found.recipe, minutes: found.minutes ?? minutes, ideas },
      { headers: cors },
    );
  } catch (error) {
    return failedCall(error, request, body);
  }
});

/** Puts an adapted recipe into the cookbook as a variant of its original. */
const saveVariant = httpAction(async (ctx, request) => {
  const denied = await guard(ctx);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as {
    sourceId?: unknown;
    talk?: unknown;
  } | null;
  const suggestion = parseSuggestion(body);
  const talk = parseTalk(body?.talk);
  const sourceId = body?.sourceId;
  if (!suggestion || !talk || !isRecipeId(sourceId)) {
    return fail(400, "Invalid request");
  }
  const { recipe, minutes } = suggestion;
  await recordWrite(ctx, "recipe");
  const recipeId = await ctx.runMutation(internal.kitchen.saveVariant, {
    sourceId,
    recipe,
    minutes,
    talk,
  });
  if (!recipeId) return fail(404, "There is no such recipe");
  return Response.json({ recipeId }, { headers: cors });
});

/** What only the cook sees next to a recipe: how it came about. */
const details = httpAction(async (ctx, request) => {
  const denied = await guard(ctx);
  if (denied) return denied;
  const recipeId = await readRecipeId(request);
  if (!recipeId) return fail(400, "Invalid request");
  const found = await ctx.runQuery(internal.kitchen.details, { recipeId });
  // Tells the app that `/dish-photo` is here, which an older backend lacks.
  return Response.json(found && { ...found, takesPhoto: true }, {
    headers: cors,
  });
});

const remove = httpAction(async (ctx, request) => {
  const denied = await guard(ctx);
  if (denied) return denied;
  const recipeId = await readRecipeId(request);
  if (!recipeId) return fail(400, "Invalid request");
  await recordWrite(ctx, "recipe");
  const removed = await ctx.runMutation(internal.kitchen.remove, { recipeId });
  if (!removed) return fail(404, "There is no such recipe");
  return Response.json({}, { headers: cors });
});

const household = httpAction(async (ctx) => {
  const denied = await guard(ctx);
  if (denied) return denied;
  const [settings, name] = await Promise.all([
    ctx.runQuery(internal.household.get, {}),
    ctx.runQuery(internal.household.cookName, {}),
  ]);
  return Response.json({ settings, name }, { headers: cors });
});

/**
 * Reads a new description of a kitchen and stores it. A guest's is only read:
 * their browser keeps it, and nothing reaches the database.
 */
const saveHousehold = httpAction(async (ctx, request) => {
  const cook = await signedIn(ctx);
  if (cook instanceof Response) return cook;
  const body: unknown = await request.json().catch(() => null);
  const input = parseHousehold(body);
  if (!input) return fail(400, "Invalid request");
  const { about } = input;
  const before = cook.owner
    ? await ctx.runQuery(internal.household.get, {})
    : null;
  let reading = before?.reading ?? nothingRead;
  if (!about) {
    reading = nothingRead;
  } else if (about !== before?.about) {
    // Only a new text costs a call to Claude.
    if (cook.owner) {
      const limited = await ownerLimit(ctx, "chat");
      if (limited) return limited;
    }
    const apiKey = env.ANTHROPIC_API_KEY;
    if (!apiKey) return fail(503, "ANTHROPIC_API_KEY is not set");
    try {
      reading = await readHousehold(claudeFor(ctx, cook, apiKey), about);
    } catch (error) {
      return failedCall(error, request, body);
    }
  }
  const settings = { ...input, reading };
  if (!cook.owner) {
    return Response.json({ ...settings, showName: false }, { headers: cors });
  }
  await recordWrite(ctx, "household");
  await ctx.runMutation(internal.household.save, settings);
  return Response.json(settings, { headers: cors });
});

/** A route that checks its input and answers with what Claude makes of it. */
const planning = <T>(
  parse: (body: unknown) => T | null,
  run: (
    claude: Caller,
    input: T,
    ctx: ActionCtx,
    cook: Cook,
    body: unknown,
  ) => Promise<unknown>,
) =>
  httpAction(async (ctx, request) => {
    const cook = await admit(ctx, "chat");
    if (cook instanceof Response) return cook;
    const apiKey = env.ANTHROPIC_API_KEY;
    if (!apiKey) return fail(503, "ANTHROPIC_API_KEY is not set");
    const body: unknown = await request.json().catch(() => null);
    const input = parse(body);
    if (input === null) return fail(400, "Invalid request");
    try {
      const claude = claudeFor(ctx, cook, apiKey);
      return Response.json(await run(claude, input, ctx, cook, body), {
        headers: cors,
      });
    } catch (error) {
      return failedCall(error, request, body);
    }
  });

/** Tells the app whether links can be read here, which needs both keys. */
const links = httpAction(async (ctx) => {
  const cook = await signedIn(ctx);
  if (cook instanceof Response) return cook;
  const available = !!env.FIRECRAWL_API_KEY && !!env.ANTHROPIC_API_KEY;
  return Response.json({ available }, { headers: cors });
});

/**
 * Makes a recipe of the cook's own from the page behind a link. Nothing is
 * stored: the answer is a suggestion like any other, with its source.
 */
const importLink = httpAction(async (ctx, request) => {
  const cook = await admit(ctx, "chat");
  if (cook instanceof Response) return cook;
  const apiKey = env.ANTHROPIC_API_KEY;
  const firecrawlKey = env.FIRECRAWL_API_KEY;
  if (!apiKey || !firecrawlKey) return fail(503, "Links are not set up here.");
  const body: unknown = await request.json().catch(() => null);
  const input = parseLinkRequest(body);
  if (!input) return fail(422, "This link cannot be imported.");
  if (cook.owner) {
    const limited = await ownerLimit(ctx, "link");
    if (limited) return limited;
  }
  const nothing: ImportAnswer = { choices: [], suggestion: null };
  try {
    // Counted before the page is read, which is paid for.
    if (!cook.owner) await spend(ctx, cook.userId, "link", 1);
    const claude = await countedClaude(ctx, cook, apiKey);
    const post = postLink(input.url);
    const url =
      post?.kind === "short"
        ? await followShortLink(post.url)
        : (post?.url ?? input.url);
    const page = url ? await readPage(firecrawlKey, url) : null;
    if (!url || !page) {
      return fail(
        422,
        post
          ? "This post could not be read. Paste the text of the recipe in place of the link."
          : "This page could not be read.",
      );
    }
    const usable = post ? isRecipePost : isRecipePage;
    if (!(await usable(claude, page))) {
      return Response.json(nothing, { headers: cors });
    }
    const suggestion = await rewritePage(
      claude,
      page,
      { ...input, url },
      await householdOf(ctx, cook, body),
    );
    const answer: ImportAnswer = {
      choices: [],
      suggestion: { ...suggestion, sourceUrl: url },
    };
    return Response.json(answer, { headers: cors });
  } catch (error) {
    if (error instanceof Copied) {
      return fail(422, "No recipe in new words came out of this page.");
    }
    return failedCall(error, request, body);
  }
});

const MAX_BASE64_LENGTH = Math.ceil((MAX_SOURCE_IMAGE_BYTES * 4) / 3) + 16;

function parseSourceImage(
  raw: unknown,
): { mimeType: string; bytes: Uint8Array<ArrayBuffer> } | null | "invalid" {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "object") return "invalid";
  const { mimeType, data } = raw as Record<string, unknown>;
  if (typeof mimeType !== "string" || !ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return "invalid";
  }
  if (
    typeof data !== "string" ||
    data.length === 0 ||
    data.length > MAX_BASE64_LENGTH
  ) {
    return "invalid";
  }
  try {
    const binary = atob(data);
    if (binary.length === 0 || binary.length > MAX_SOURCE_IMAGE_BYTES) {
      return "invalid";
    }
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { mimeType, bytes };
  } catch {
    return "invalid";
  }
}

/**
 * Generates a Saucy Fork studio product photo from an ingredient list and an
 * optional cooked-dish photo (adapted into the unified look by the image model).
 */
const productPhoto = httpAction(async (ctx, request) => {
  const denied = await guard(ctx, "productPhoto");
  if (denied) return denied;
  if (!env.TREG_TOKEN) return fail(503, "TREG_TOKEN is not set");

  const raw = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const parsed = parseProductPhotoInput(raw);
  if (!parsed) return fail(400, "Invalid request");

  const sourceImage = parseSourceImage(raw?.sourceImage);
  if (sourceImage === "invalid") return fail(400, "Invalid source image");

  // Before the picture is made, because making it costs money.
  const recipeId: Id<"recipes"> | null = await ctx.runQuery(
    internal.recipes.findOwn,
    { recipeId: parsed.recipeId },
  );
  if (!recipeId) return fail(404, "There is no such recipe");

  const identity = await ctx.auth.getUserIdentity();
  const premium = isPremium(identity!.subject);

  await recordWrite(ctx, "photo");
  let sourceId: Id<"_storage"> | undefined;
  try {
    if (sourceImage) {
      sourceId = await ctx.storage.store(
        new Blob([sourceImage.bytes], { type: sourceImage.mimeType }),
      );
    }
    const result = await ctx.runAction(
      internal.dishPhoto.generateProductPhoto,
      {
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ingredients: parsed.ingredients,
        ...(parsed.ground !== undefined ? { ground: parsed.ground } : {}),
        recipeId,
        premium,
        ...(sourceId !== undefined ? { sourceImageId: sourceId } : {}),
      },
    );
    return Response.json(result, { headers: cors });
  } catch (error) {
    console.error(error);
    await report(error, request);
    // With a photo, the recipe keeps the cook's own one. Without, nothing does.
    if (sourceId) {
      await ctx.storage.delete(sourceId).catch(() => {});
    }
    return fail(502, "Could not generate product photo.");
  }
});

/** The type of a photo by how its bytes start, or null for any other file. */
async function imageTypeOf(file: Blob) {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const text = String.fromCharCode(...head);
  if (text.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (text.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (text.startsWith("RIFF") && text.slice(8) === "WEBP") return "image/webp";
  return null;
}

const tooLarge = () => fail(413, "This photo is too large.");

/**
 * Makes the cook's own photo, sent as the body, the photo of exactly this
 * version. The pages get the variants made from it, never the file itself. If
 * that fails, the photo before stays.
 */
const dishPhoto = httpAction(async (ctx, request) => {
  const denied = await guard(ctx);
  if (denied) return denied;
  const id = new URL(request.url).searchParams.get("recipeId");
  if (!isRecipeId(id)) return fail(400, "Invalid request");
  const recipeId: Id<"recipes"> | null = await ctx.runQuery(
    internal.recipes.findOwn,
    { recipeId: id },
  );
  if (!recipeId) return fail(404, "There is no such recipe");
  // Before reading, so that a huge body is not taken in.
  if (Number(request.headers.get("Content-Length")) > MAX_DISH_PHOTO_BYTES) {
    return tooLarge();
  }
  const file = await request.blob();
  if (file.size > MAX_DISH_PHOTO_BYTES) return tooLarge();
  const type = await imageTypeOf(file);
  if (!type) return fail(415, "This file is no JPEG, PNG or WebP photo.");

  await recordWrite(ctx, "photo");
  const imageId = await ctx.storage.store(new Blob([file], { type }));
  try {
    await ctx.runAction(internal.dishImages.attach, {
      recipeId,
      imageId,
      isAi: false,
    });
  } catch (error) {
    console.error(error);
    await report(error, request);
    // `attach` cleans up after itself, unless it never ran.
    await ctx.runMutation(internal.recipes.discardImage, {
      recipeId,
      ids: [imageId],
    });
    return fail(502, "The photo could not be saved.");
  }
  return Response.json({}, { headers: cors });
});

const preflight = httpAction(
  async () => new Response(null, { status: 204, headers: cors }),
);

const http = httpRouter();
for (const [path, handler] of [
  ["/access", access],
  ["/token", token],
  ["/speak", speak],
  ["/chat", chat],
  ["/recipe", recipe],
  ["/finish", finish],
  ["/dishes", dishes],
  ["/save", save],
  ["/adapt", adapt],
  ["/save-variant", saveVariant],
  ["/details", details],
  ["/delete", remove],
  ["/household", household],
  ["/household/save", saveHousehold],
  ["/links", links],
  ["/import-link", importLink],
  // The photo is only read. It is not stored.
  ["/look", planning(parsePhoto, readPhoto)],
  [
    "/directions",
    planning(parseDirectionsRequest, async (claude, input, ctx, cook, body) =>
      findDirections(
        claude,
        input,
        await ctx.runQuery(internal.kitchen.dishes, {
          publicOnly: !cook.owner,
        }),
        await householdOf(ctx, cook, body),
      ),
    ),
  ],
  [
    "/suggest",
    planning(parseSuggestRequest, async (claude, input, ctx, cook, body) => {
      const household = await householdOf(ctx, cook, body);
      return input.source
        ? importRecipe(claude, input.source, input, household)
        : suggest(claude, input, household);
    }),
  ],
  [
    "/refine",
    planning(parseRefineRequest, async (claude, input, ctx, cook, body) =>
      refine(claude, input, await householdOf(ctx, cook, body)),
    ),
  ],
  ["/transcript", transcript],
  ["/product-photo", productPhoto],
  ["/dish-photo", dishPhoto],
] as const) {
  http.route({ path, method: "POST", handler });
  http.route({ path, method: "OPTIONS", handler: preflight });
}
export default http;
