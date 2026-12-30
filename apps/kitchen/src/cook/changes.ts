import {
  sameStep,
  type CookRecipe,
  type StepTimer,
} from "@saucy-fork/backend/cooking";
import { diffWords } from "./diff";

/** The recipe as printed, as it is cooked now, and with a proposed change. */
export type Versions = {
  original: CookRecipe;
  current: CookRecipe;
  proposed: CookRecipe | null;
};

export type Mark = "printed" | "applied" | "proposed";

export type MarkedText = { text: string; struck: string; mark: Mark };

/** Splits a step text into printed words and stickers. */
export function markStep(versions: Versions, index: number): MarkedText[] {
  const { original, current, proposed } = versions;
  const printed = original.steps[index].text;
  const applied = new Set(
    diffWords(printed, current.steps[index].text).map((piece) =>
      JSON.stringify(piece),
    ),
  );
  return diffWords(printed, (proposed ?? current).steps[index].text).map(
    (piece) =>
      piece.type === "same"
        ? { text: piece.text, struck: "", mark: "printed" }
        : {
            text: piece.new,
            struck: piece.old,
            mark: applied.has(JSON.stringify(piece)) ? "applied" : "proposed",
          },
  );
}

export type AmountCell = {
  name: string;
  amount: string;
  /** The printed amount, when it is no longer true. */
  struck: string;
  added: boolean;
  removed: boolean;
  mark: Mark;
};

const amountIn = (recipe: CookRecipe, name: string, step?: number) =>
  step === undefined || recipe.steps[step].uses.includes(name)
    ? recipe.ingredients.find((item) => item.name === name)?.amount
    : undefined;

/** The amounts of one step, or of the whole recipe. */
export function markAmounts(versions: Versions, step?: number): AmountCell[] {
  const { original, current, proposed } = versions;
  const target = proposed ?? current;
  const names = [original, current, target].flatMap((recipe) =>
    step === undefined
      ? recipe.ingredients.map((item) => item.name)
      : recipe.steps[step].uses,
  );
  const cells: AmountCell[] = [];
  for (const name of new Set(names)) {
    const printed = amountIn(original, name, step);
    const now = amountIn(target, name, step);
    if (printed === undefined && now === undefined) continue;
    const settled = amountIn(current, name, step) === now;
    cells.push({
      name,
      amount: now ?? "",
      struck: printed !== undefined && printed !== now ? printed : "",
      added: printed === undefined,
      removed: now === undefined,
      mark: printed === now ? "printed" : settled ? "applied" : "proposed",
    });
  }
  return cells;
}

const describeTimer = (timer?: StepTimer) =>
  timer ? `${timer.label} ${timer.minutes} min` : "none";

export type Difference = {
  kind: "amount" | "text";
  /** For an amount the next step that needs it, if there is still one. */
  step: number | null;
  text: string;
};

/**
 * Lists what differs between two recipes, for example "2 EL → 2½ EL". Amounts
 * belong to a step from `from` on, because the earlier ones are done.
 */
export function listDifferences(
  before: CookRecipe,
  after: CookRecipe,
  from = 0,
): Difference[] {
  const differences: Difference[] = [];
  const names = new Set(
    [...before.ingredients, ...after.ingredients].map((item) => item.name),
  );
  for (const name of names) {
    const old = amountIn(before, name);
    const now = amountIn(after, name);
    if (old === now) continue;
    const source = now === undefined ? before : after;
    const step = source.steps.findIndex(
      (item, index) =>
        index >= from && (item.uses.includes(name) || item.text.includes(name)),
    );
    differences.push({
      kind: "amount",
      step: step < 0 ? null : step,
      text:
        old === undefined
          ? `+ ${name} ${now}`
          : now === undefined
            ? `− ${name}`
            : `${name} ${old} → ${now}`,
    });
  }
  after.steps.forEach((step, index) => {
    const old = before.steps[index];
    if (sameStep(old, step)) return;
    const pieces = diffWords(old.text, step.text);
    const words = pieces.flatMap((piece, at) => {
      if (piece.type === "same") return [];
      if (!piece.old) return `+ ${piece.new}`;
      if (!piece.new) return `− ${piece.old}`;
      // The word after it says what changed: "drei → vier Minuten".
      const following = pieces[at + 1];
      const unit =
        following?.type === "same" ? ` ${following.text.split(" ")[0]}` : "";
      return `${piece.old} → ${piece.new}${unit}`;
    });
    const timers = [describeTimer(old.timer), describeTimer(step.timer)];
    if (words.length === 0 && timers[0] !== timers[1]) {
      words.push(`Timer ${timers.join(" → ")}`);
    }
    if (words.length) {
      differences.push({ kind: "text", step: index, text: words.join(", ") });
    }
  });
  return differences;
}

/** The steps that a change made at step `from` puts a sticker on. */
export function changedSteps(
  before: CookRecipe,
  after: CookRecipe,
  from = 0,
): number[] {
  const listed = listDifferences(before, after, from).map(({ step }) => step);
  return after.steps.flatMap((step, index) => {
    const amounts =
      index >= from &&
      step.uses.some(
        (name) => amountIn(before, name) !== amountIn(after, name),
      );
    const changed = !sameStep(before.steps[index], step) || amounts;
    return changed || listed.includes(index) ? index : [];
  });
}

/** Joins what belongs to the same step into one line, the current step first. */
export function groupByStep(
  differences: Difference[],
  current: number,
): { step: number | null; text: string }[] {
  const groups = new Map<number | null, string[]>();
  for (const { step, text } of differences) {
    groups.set(step, [...(groups.get(step) ?? []), text]);
  }
  const rank = (step: number | null) =>
    step === current ? -1 : (step ?? Infinity);
  return [...groups]
    .map(([step, texts]) => ({ step, text: texts.join(", ") }))
    .sort((a, b) => rank(a.step) - rank(b.step));
}
