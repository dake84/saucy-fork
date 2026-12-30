import Anthropic from "@anthropic-ai/sdk";
import { sampleRecipe } from "./sampleRecipe";

export type ChatTurn = { role: "user" | "assistant"; text: string };

export type CookEvent =
  | { type: "text"; delta: string }
  | { type: "step"; index: number }
  | { type: "timer"; minutes: number; label: string }
  | { type: "note"; text: string }
  | { type: "error"; message: string }
  | { type: "done" };

const SYSTEM = `You are the voice of a cooking app. The cook stands at the stove and hears your answer read aloud.
Answer in the language the cook speaks, German by default. Use one to three short spoken sentences.
Plain text only: no lists, markdown or emojis. Write units as words ("Gramm", "Esslöffel").
When you move to another step, call goToStep and then say what to do.
When asked how to refine the dish, suggest one or two concrete changes using the ingredients or common pantry items.
Call saveNote only when the cook asks you to remember something or agrees to a change.

Recipe:
${JSON.stringify(sampleRecipe, null, 2)}`;

const tools: Anthropic.Beta.BetaTool[] = [
  {
    name: "goToStep",
    description:
      "Show another recipe step on screen. Steps are numbered from 1.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: { step: { type: "integer" } },
      required: ["step"],
    },
  },
  {
    name: "startTimer",
    description: "Start a kitchen timer.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: { minutes: { type: "number" }, label: { type: "string" } },
      required: ["minutes", "label"],
    },
  },
  {
    name: "saveNote",
    description: "Save a note for the next time this dish is cooked.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: { text: { type: "string" } },
      required: ["text"],
    },
  },
];

function runTool(
  name: string,
  input: unknown,
  emit: (event: CookEvent) => void,
): { result: string; isError?: boolean } {
  const args = (input ?? {}) as Record<string, unknown>;
  if (name === "goToStep") {
    const step = args.step;
    if (
      typeof step === "number" &&
      Number.isInteger(step) &&
      step >= 1 &&
      step <= sampleRecipe.steps.length
    ) {
      emit({ type: "step", index: step - 1 });
      return { result: sampleRecipe.steps[step - 1] };
    }
  }
  if (name === "startTimer") {
    const { minutes, label } = args;
    if (
      typeof minutes === "number" &&
      minutes > 0 &&
      typeof label === "string"
    ) {
      emit({ type: "timer", minutes, label });
      return { result: "Timer started." };
    }
  }
  if (name === "saveNote" && typeof args.text === "string" && args.text) {
    emit({ type: "note", text: args.text });
    return { result: "Note saved." };
  }
  return { result: "Invalid tool call.", isError: true };
}

export async function cookReply(
  apiKey: string,
  history: ChatTurn[],
  step: number,
  notes: string[],
  emit: (event: CookEvent) => void,
): Promise<void> {
  const client = new Anthropic({ apiKey });
  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((turn) => ({
    role: turn.role,
    content: turn.text,
  }));
  // Volatile state goes last so the system prompt and tools stay cacheable.
  const last = messages[messages.length - 1];
  last.content = [
    {
      type: "text",
      text: `[Current step: ${step + 1} of ${sampleRecipe.steps.length}. Saved notes: ${notes.join("; ") || "none"}]`,
    },
    { type: "text", text: history[history.length - 1].text },
  ];

  for (let round = 0; round < 4; round++) {
    const stream = client.beta.messages.stream({
      model: "claude-opus-5-6",
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      cache_control: { type: "ephemeral" },
      system: SYSTEM,
      tools,
      messages,
    });
    stream.on("text", (delta) => emit({ type: "text", delta }));
    const message = await stream.finalMessage();

    if (message.stop_reason === "end_turn") return;
    if (message.stop_reason !== "tool_use") {
      throw new Error(`Claude stopped early: ${message.stop_reason}`);
    }
    messages.push({ role: "assistant", content: message.content });
    messages.push({
      role: "user",
      content: message.content
        .filter((block) => block.type === "tool_use")
        .map((block) => {
          const { result, isError } = runTool(block.name, block.input, emit);
          return {
            type: "tool_result" as const,
            tool_use_id: block.id,
            content: result,
            is_error: isError,
          };
        }),
    });
  }
}
