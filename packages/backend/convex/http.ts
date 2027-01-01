import { httpRouter } from "convex/server";
import { isOwner, isPremium, isTestCook } from "./accounts";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  env,
  httpAction as convexHttpAction,
  type ActionCtx,
} from "./_generated/server";
import { cookReply } from "./cook";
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
import { Refusal, REFUSAL_SENTENCE } from "./model";
import { reportError } from "./monitoring";
import {
  adaptIdeas,
  findDirections,
  importRecipe,
  readHousehold,
  readPhoto,
  refine,
  suggest,
} from "./plan";
import {
  MAX_DISH_PHOTO_BYTES,
  parseDirectionsRequest,
  nothingRead,
  parseHousehold,
  parsePhoto,
  parseRefineRequest,
  parseSuggestion,
  parseSuggestRequest,
  parseTalk,
} from "./planning";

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

/** The answer when a call to Claude brought nothing. */
async function failedCall(error: unknown, request: Request): Promise<Response> {
  if (error instanceof Refusal) return fail(422, REFUSAL_SENTENCE);
  console.error(error);
  await report(error, request);
  return fail(502, "Claude is not reachable right now.");
}

/**
 * Returns an error response unless the owner sent the request and is within
 * the limits. Name the paid service that the request is going to use.
 */
async function guard(
  ctx: ActionCtx,
  paid?: PaidService,
  reads = false,
): Promise<Response | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return fail(401, "Please sign in first.");
  // Anyone can have an account, so being signed in is not enough.
  // The test cook only passes routes that read: nothing paid, nothing changed.
  if (!isOwner(identity.subject) && !(reads && isTestCook(identity.subject))) {
    return fail(403, "This kitchen belongs to someone else.");
  }
  if (!paid) return null;
  const use = await kitchenLimiter.limit(ctx, paid);
  if (use.ok) return null;
  const minutes = Math.max(1, Math.ceil(use.retryAfter / 60_000));
  return fail(429, `Too many requests. Try again in ${minutes} min.`);
}

/**
 * The test cook's sessions are recorded where anyone with the link can watch,
 * so they are shown no drafts. Call only after `guard` let the request pass.
 */
async function seesPublicOnly(ctx: ActionCtx) {
  const identity = await ctx.auth.getUserIdentity();
  return isTestCook(identity!.subject);
}

/** Tells the app whether the signed-in visitor may cook here. */
const access = httpAction(
  async (ctx) =>
    (await guard(ctx, undefined, true)) ??
    new Response(null, { status: 204, headers: cors }),
);

/** Short-lived AssemblyAI token, so the API key never reaches the browser. */
const token = httpAction(async (ctx, request) => {
  const product = new URL(request.url).searchParams.get("product");
  if (product !== "streaming" && product !== "tts") {
    return fail(400, "Unknown product");
  }
  const denied = await guard(ctx, product);
  if (denied) return denied;
  const key = env.ASSEMBLYAI_API_KEY;
  if (!key) return fail(503, "ASSEMBLYAI_API_KEY is not set");
  const host = product === "tts" ? "token.us" : "token";
  const response = await fetch(`https://${host}.assemblyai.com/v1/token`, {
    method: "POST",
    headers: { Authorization: key, "Content-Type": "application/json" },
    body: JSON.stringify({
      product,
      expires_in_seconds: 60,
      ...(product === "streaming" && { max_session_duration_seconds: 3600 }),
    }),
  });
  if (!response.ok) {
    const problem = new Error(`AssemblyAI answered ${response.status}`);
    await report(problem, request);
    return fail(502, `AssemblyAI: ${response.status}`);
  }
  const { token } = (await response.json()) as { token: string };
  return Response.json({ token }, { headers: cors });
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

/** Streams Claude's answer as one JSON event per line. */
const chat = httpAction(async (ctx, request) => {
  const denied = await guard(ctx, "chat");
  if (denied) return denied;
  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) return fail(503, "ANTHROPIC_API_KEY is not set");
  const chatRequest = parseChatRequest(await request.json().catch(() => null));
  if (!chatRequest) return fail(400, "Invalid request");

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
        await cookReply(apiKey, chatRequest, emit);
        emit({ type: "done" });
      } catch (error) {
        console.error(error);
        emit({ type: "error", message: "Claude is not reachable right now." });
        await report(error, request);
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

/** Returns a recipe to cook. */
const recipe = httpAction(async (ctx, request) => {
  const denied = await guard(ctx, undefined, true);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as {
    recipeId?: unknown;
  } | null;
  if (!isRecipeId(body?.recipeId)) return fail(400, "Invalid request");
  const found = await ctx.runQuery(internal.recipes.load, {
    recipeId: body.recipeId,
    publicOnly: await seesPublicOnly(ctx),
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
  const recipeId = await ctx.runMutation(internal.cookings.record, body);
  return Response.json({ recipeId }, { headers: cors });
});

/** Stores what was said, so misheard sentences can be looked up. */
const transcript = httpAction(async (ctx, request) => {
  const denied = await guard(ctx);
  if (denied) return denied;
  const body = parseTranscriptRequest(await request.json().catch(() => null));
  if (!body) return fail(400, "Invalid request");
  await ctx.runMutation(internal.transcripts.add, body);
  return Response.json({}, { headers: cors });
});

/** Lists the cook's own dishes with the notes from last time. */
const dishes = httpAction(async (ctx) => {
  const denied = await guard(ctx, undefined, true);
  if (denied) return denied;
  const shown = await ctx.runQuery(internal.kitchen.dishes, {
    publicOnly: await seesPublicOnly(ctx),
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
  const { recipe, minutes } = suggestion;
  const recipeId = await ctx.runMutation(internal.kitchen.saveRecipe, {
    recipe,
    minutes,
    talk,
  });
  return Response.json({ recipeId }, { headers: cors });
});

const readRecipeId = async (request: Request) => {
  const body = (await request.json().catch(() => null)) as {
    recipeId?: unknown;
  } | null;
  return isRecipeId(body?.recipeId) ? body.recipeId : null;
};

/** An own recipe as a suggestion to change, with wishes to tap. */
const adapt = httpAction(async (ctx, request) => {
  const denied = await guard(ctx, "chat");
  if (denied) return denied;
  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) return fail(503, "ANTHROPIC_API_KEY is not set");
  const recipeId = await readRecipeId(request);
  if (!recipeId) return fail(400, "Invalid request");
  const found = await ctx.runQuery(internal.kitchen.toAdapt, { recipeId });
  if (!found) return fail(404, "There is no such recipe");
  try {
    const household = await ctx.runQuery(internal.household.get, {});
    const { minutes, ideas } = await adaptIdeas(
      apiKey,
      found.recipe,
      household,
    );
    return Response.json(
      { recipe: found.recipe, minutes: found.minutes ?? minutes, ideas },
      { headers: cors },
    );
  } catch (error) {
    return failedCall(error, request);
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

const saveHousehold = httpAction(async (ctx, request) => {
  const denied = await guard(ctx);
  if (denied) return denied;
  const input = parseHousehold(await request.json().catch(() => null));
  if (!input) return fail(400, "Invalid request");
  const { about } = input;
  const before = await ctx.runQuery(internal.household.get, {});
  let reading = before?.reading ?? nothingRead;
  if (!about) {
    reading = nothingRead;
  } else if (about !== before?.about) {
    // Only a new text costs a call to Claude.
    const limited = await guard(ctx, "chat");
    if (limited) return limited;
    const apiKey = env.ANTHROPIC_API_KEY;
    if (!apiKey) return fail(503, "ANTHROPIC_API_KEY is not set");
    try {
      reading = await readHousehold(apiKey, about);
    } catch (error) {
      return failedCall(error, request);
    }
  }
  const settings = { ...input, reading };
  await ctx.runMutation(internal.household.save, settings);
  return Response.json(settings, { headers: cors });
});

/** A route that checks its input and answers with what Claude makes of it. */
const planning = <T>(
  parse: (body: unknown) => T | null,
  run: (apiKey: string, input: T, ctx: ActionCtx) => Promise<unknown>,
) =>
  httpAction(async (ctx, request) => {
    const denied = await guard(ctx, "chat");
    if (denied) return denied;
    const apiKey = env.ANTHROPIC_API_KEY;
    if (!apiKey) return fail(503, "ANTHROPIC_API_KEY is not set");
    const input = parse(await request.json().catch(() => null));
    if (input === null) return fail(400, "Invalid request");
    try {
      return Response.json(await run(apiKey, input, ctx), { headers: cors });
    } catch (error) {
      return failedCall(error, request);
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
  // The photo is only read. It is not stored.
  ["/look", planning(parsePhoto, readPhoto)],
  [
    "/directions",
    planning(parseDirectionsRequest, async (apiKey, input, ctx) =>
      findDirections(
        apiKey,
        input,
        await ctx.runQuery(internal.kitchen.dishes, {}),
        await ctx.runQuery(internal.household.get, {}),
      ),
    ),
  ],
  [
    "/suggest",
    planning(parseSuggestRequest, async (apiKey, input, ctx) => {
      const household = await ctx.runQuery(internal.household.get, {});
      return input.source
        ? importRecipe(apiKey, input.source, input, household)
        : suggest(apiKey, input, household);
    }),
  ],
  [
    "/refine",
    planning(parseRefineRequest, async (apiKey, input, ctx) =>
      refine(apiKey, input, await ctx.runQuery(internal.household.get, {})),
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
