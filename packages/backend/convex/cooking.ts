/** The recipe while it is being cooked. Shared by cook mode and the backend. */
import type { Speech } from "./speech";

export type Ingredient = { name: string; amount: string };
export type StepTimer = { label: string; minutes: number };
export type Step = {
  text: string;
  /** Names of the ingredients this step needs. */
  uses: string[];
  timer?: StepTimer;
};
export type CookRecipe = {
  title: string;
  servings: number;
  ingredients: Ingredient[];
  steps: Step[];
};

/** A change to the recipe. Adding or removing steps is not possible yet. */
export type Change = {
  summary: string;
  /** An unknown name adds an ingredient, the amount `null` takes it out. */
  ingredients: { name: string; amount: string | null }[];
  /** Steps count from 0. Fields left out stay as they are. */
  steps: {
    index: number;
    text?: string;
    uses?: string[];
    timer?: StepTimer | null;
  }[];
};

export type ChatTurn = { role: "user" | "assistant"; text: string };
export type Phase = "cooking" | "closing";

export type ChatRequest = {
  history: ChatTurn[];
  phase: Phase;
  step: number;
  notes: string[];
  recipe: CookRecipe;
  changed: boolean;
  proposal: Change | null;
  timers: { label: string; secondsLeft: number }[];
  /** What is spoken by default. German without it. */
  language?: Speech;
};

export type FinishRequest = {
  sessionId: string;
  /** The recipe that was cooked. Null for the sample recipe. */
  recipeId: string | null;
  recipe: CookRecipe;
  notes: string[];
  draft: CookRecipe | null;
};

export type TranscriptLine = {
  at: number;
  role: "user" | "assistant";
  text: string;
  outcome: "command" | "question" | "ignored" | "answer";
};

export type TranscriptRequest = { sessionId: string; lines: TranscriptLine[] };

export type CookEvent =
  | { type: "text"; delta: string }
  | { type: "step"; index: number }
  | { type: "timer"; minutes: number; label: string }
  | { type: "stopTimer"; label: string }
  | { type: "note"; text: string }
  | { type: "proposal"; change: Change }
  | { type: "answer"; accept: boolean }
  | { type: "draft"; recipe: CookRecipe }
  | { type: "finish" }
  /** `limit`: the message says which limit is reached, for the cook. */
  | { type: "error"; message: string; limit?: boolean }
  /** Claude declines. What it said so far does not count. */
  | { type: "refusal" }
  | { type: "done" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= max;

const isList = (value: unknown, max: number): value is unknown[] =>
  Array.isArray(value) && value.length <= max;

export const isTexts = (
  value: unknown,
  max: number,
  length: number,
): value is string[] =>
  isList(value, max) && value.every((item) => isText(item, length));

/** Returns the timer, or null when the value is not a usable one. */
export function parseTimer(value: unknown): StepTimer | null {
  if (!isRecord(value)) return null;
  const { label, minutes } = value;
  if (!isText(label, 40) || typeof minutes !== "number") return null;
  if (!(minutes > 0 && minutes <= 24 * 60)) return null;
  return { label, minutes };
}

/** Checks a recipe from outside and drops every unknown field. */
export function parseRecipe(value: unknown): CookRecipe | null {
  if (!isRecord(value)) return null;
  const { title, servings } = value;
  if (!isText(title, 200)) return null;
  if (!Number.isInteger(servings)) return null;
  if ((servings as number) < 1 || (servings as number) > 100) return null;
  if (!isList(value.ingredients, 60) || !isList(value.steps, 40)) return null;
  if (value.steps.length === 0) return null;

  const ingredients: Ingredient[] = [];
  for (const item of value.ingredients) {
    if (!isRecord(item) || !isText(item.name, 100)) return null;
    if (typeof item.amount !== "string" || item.amount.length > 60) return null;
    ingredients.push({ name: item.name, amount: item.amount });
  }
  const names = new Set(ingredients.map((item) => item.name));
  if (names.size !== ingredients.length) return null;

  const steps: Step[] = [];
  for (const item of value.steps) {
    if (!isRecord(item) || !isText(item.text, 1500)) return null;
    if (!isTexts(item.uses, 60, 100)) return null;
    const uses = item.uses;
    if (!uses.every((name) => names.has(name))) return null;
    const step: Step = { text: item.text, uses };
    if (item.timer !== undefined) {
      const timer = parseTimer(item.timer);
      if (!timer) return null;
      step.timer = timer;
    }
    steps.push(step);
  }
  return { title, servings: servings as number, ingredients, steps };
}

/** Checks a change against the recipe. A string says what is wrong with it. */
export function parseChange(
  value: unknown,
  recipe: CookRecipe,
): Change | string {
  if (!isRecord(value)) return "The change must be an object.";
  if (!isText(value.summary, 200)) return "summary is missing or too long.";
  const givenIngredients = value.ingredients ?? [];
  const givenSteps = value.steps ?? [];
  if (!isList(givenIngredients, 20)) return "ingredients must be a list.";
  if (!isList(givenSteps, 40)) return "steps must be a list.";

  const change: Change = { summary: value.summary, ingredients: [], steps: [] };
  const names = new Set(recipe.ingredients.map((item) => item.name));
  for (const item of givenIngredients) {
    if (!isRecord(item) || !isText(item.name, 100)) {
      return "Every ingredient needs a name.";
    }
    const { name, amount } = item;
    if (amount === null) {
      if (!names.has(name)) return `There is no ingredient "${name}".`;
    } else if (!isText(amount, 60)) {
      return `The amount of "${name}" must be a text or null.`;
    }
    change.ingredients.push({ name, amount });
  }
  for (const item of change.ingredients) {
    if (item.amount === null) names.delete(item.name);
    else names.add(item.name);
  }

  for (const item of givenSteps) {
    if (!isRecord(item)) return "Every step must be an object.";
    const { index, text, uses, timer } = item;
    if (!Number.isInteger(index) || !recipe.steps[index as number]) {
      return "Unknown step.";
    }
    const step: Change["steps"][number] = { index: index as number };
    if (text !== undefined) {
      if (!isText(text, 1500)) return "A step text is empty or too long.";
      step.text = text;
    }
    if (uses !== undefined) {
      if (!isTexts(uses, 60, 100)) return "uses must be a list of names.";
      const unknown = uses.find((name) => !names.has(name));
      if (unknown) return `"${unknown}" is not among the ingredients.`;
      step.uses = uses;
    }
    if (timer === null) step.timer = null;
    else if (timer !== undefined) {
      const parsed = parseTimer(timer);
      if (!parsed) return "A timer needs a label and minutes above 0.";
      step.timer = parsed;
    }
    change.steps.push(step);
  }
  if (sameRecipe(recipe, applyChange(recipe, change))) {
    return "This changes nothing.";
  }
  return change;
}

/** Returns the changed copy. The given recipe stays untouched. */
export function applyChange(recipe: CookRecipe, change: Change): CookRecipe {
  const ingredients = [...recipe.ingredients];
  for (const { name, amount } of change.ingredients) {
    const at = ingredients.findIndex((item) => item.name === name);
    if (amount === null) {
      if (at >= 0) ingredients.splice(at, 1);
    } else if (at >= 0) ingredients[at] = { name, amount };
    else ingredients.push({ name, amount });
  }
  const names = new Set(ingredients.map((item) => item.name));
  const steps = recipe.steps.map((step, index) => {
    const next: Step = { ...step };
    for (const edit of change.steps) {
      if (edit.index !== index) continue;
      if (edit.text !== undefined) next.text = edit.text;
      if (edit.uses !== undefined) next.uses = edit.uses;
      if (edit.timer === null) delete next.timer;
      else if (edit.timer) next.timer = edit.timer;
    }
    next.uses = next.uses.filter((name) => names.has(name));
    return next;
  });
  return { ...recipe, ingredients, steps };
}

export const sameStep = (a: Step, b: Step) =>
  a.text === b.text &&
  a.uses.join("\n") === b.uses.join("\n") &&
  a.timer?.label === b.timer?.label &&
  a.timer?.minutes === b.timer?.minutes;

export const sameRecipe = (a: CookRecipe, b: CookRecipe) =>
  a.title === b.title &&
  a.servings === b.servings &&
  a.ingredients.length === b.ingredients.length &&
  a.ingredients.every(
    ({ name, amount }, index) =>
      b.ingredients[index].name === name &&
      b.ingredients[index].amount === amount,
  ) &&
  a.steps.length === b.steps.length &&
  a.steps.every((step, index) => sameStep(step, b.steps[index]));
