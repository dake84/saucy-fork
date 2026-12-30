import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { env, httpAction } from "./_generated/server";
import { sampleRecipe } from "./sampleRecipe";
import { cookReply, type ChatTurn, type CookEvent } from "./cook";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_SOURCE_IMAGE_BYTES,
  parseProductPhotoInput,
} from "./dishPhotoPrompt";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Passcode",
};

const fail = (status: number, message: string) =>
  new Response(message, { status, headers: cors });

/** Returns an error response unless the request carries the passcode. */
function guard(request: Request): Response | null {
  const passcode = env.PROTOTYPE_PASSCODE;
  if (!passcode) return fail(503, "PROTOTYPE_PASSCODE is not set");
  if (request.headers.get("X-Passcode") !== passcode) {
    return fail(401, "Wrong passcode");
  }
  return null;
}

/** Short-lived AssemblyAI token, so the API key never reaches the browser. */
const token = httpAction(async (_ctx, request) => {
  const denied = guard(request);
  if (denied) return denied;
  const key = env.ASSEMBLYAI_API_KEY;
  if (!key) return fail(503, "ASSEMBLYAI_API_KEY is not set");
  const product = new URL(request.url).searchParams.get("product");
  if (product !== "streaming" && product !== "tts") {
    return fail(400, "Unknown product");
  }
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
  if (!response.ok) return fail(502, `AssemblyAI: ${response.status}`);
  const { token } = (await response.json()) as { token: string };
  return Response.json({ token }, { headers: cors });
});

function isChatBody(
  body: unknown,
): body is { history: ChatTurn[]; step: number; notes: string[] } {
  const b = body as { history?: unknown; step?: unknown; notes?: unknown };
  return (
    Array.isArray(b?.history) &&
    b.history.length > 0 &&
    b.history.length <= 40 &&
    b.history.every(
      (turn: ChatTurn) =>
        (turn?.role === "user" || turn?.role === "assistant") &&
        typeof turn.text === "string" &&
        turn.text.length > 0 &&
        turn.text.length <= 2000,
    ) &&
    (b.history[b.history.length - 1] as ChatTurn).role === "user" &&
    Number.isInteger(b.step) &&
    (b.step as number) >= 0 &&
    (b.step as number) < sampleRecipe.steps.length &&
    Array.isArray(b.notes) &&
    b.notes.length <= 20 &&
    b.notes.every((note) => typeof note === "string" && note.length <= 500)
  );
}

/** Streams Claude's answer as one JSON event per line. */
const chat = httpAction(async (_ctx, request) => {
  const denied = guard(request);
  if (denied) return denied;
  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) return fail(503, "ANTHROPIC_API_KEY is not set");
  const body: unknown = await request.json().catch(() => null);
  if (!isChatBody(body)) return fail(400, "Invalid request");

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
        await cookReply(apiKey, body.history, body.step, body.notes, emit);
        emit({ type: "done" });
      } catch (error) {
        console.error(error);
        emit({ type: "error", message: "Claude is not reachable right now." });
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
 * optional cooked-dish photo (adapted into the unified look by Nano Banana).
 */
const productPhoto = httpAction(async (ctx, request) => {
  const denied = guard(request);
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

  let tempSourceId: Id<"_storage"> | undefined;
  try {
    if (sourceImage) {
      tempSourceId = await ctx.storage.store(
        new Blob([sourceImage.bytes], { type: sourceImage.mimeType }),
      );
    }
    const result = await ctx.runAction(
      internal.dishPhoto.generateProductPhoto,
      {
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ingredients: parsed.ingredients,
        ...(parsed.ground !== undefined ? { ground: parsed.ground } : {}),
        ...(parsed.recipeId !== undefined
          ? { recipeId: parsed.recipeId as Id<"recipes"> }
          : {}),
        ...(tempSourceId !== undefined ? { sourceImageId: tempSourceId } : {}),
      },
    );
    return Response.json(result, { headers: cors });
  } catch (error) {
    console.error(error);
    return fail(502, "Could not generate product photo.");
  } finally {
    if (tempSourceId) {
      await ctx.storage.delete(tempSourceId).catch(() => {});
    }
  }
});

const preflight = httpAction(
  async () => new Response(null, { status: 204, headers: cors }),
);

const http = httpRouter();
for (const [path, handler] of [
  ["/token", token],
  ["/chat", chat],
  ["/product-photo", productPhoto],
] as const) {
  http.route({ path, method: "POST", handler });
  http.route({ path, method: "OPTIONS", handler: preflight });
}
export default http;
