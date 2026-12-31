import { v } from "convex/values";
import { sameStep, type CookRecipe } from "./cooking";

/** How an ingredient of a version differs from the original. */
export type IngredientChange = {
  kind: "added" | "removed" | "amount";
  name: string;
  /** The amount in the version, for a removed ingredient the original one. */
  amount: string;
  /** The original amount, if both have the ingredient. */
  was: string | null;
};

/** What `describeChanges` returns, for the functions that hand it out. */
export const changesValidator = v.object({
  ingredients: v.array(
    v.object({
      kind: v.union(
        v.literal("added"),
        v.literal("removed"),
        v.literal("amount"),
      ),
      name: v.string(),
      amount: v.string(),
      was: v.union(v.string(), v.null()),
    }),
  ),
  steps: v.number(),
});

type Cookable = Pick<CookRecipe, "ingredients" | "steps">;

/** What makes a version different, short enough for a label. */
export function describeChanges(
  original: Cookable,
  version: Cookable,
): { ingredients: IngredientChange[]; steps: number } {
  const before = new Map(original.ingredients.map((i) => [i.name, i.amount]));
  const after = new Set(version.ingredients.map(({ name }) => name));

  const added: IngredientChange[] = [];
  const amounts: IngredientChange[] = [];
  for (const { name, amount } of version.ingredients) {
    const old = before.get(name);
    if (old === undefined)
      added.push({ kind: "added", name, amount, was: null });
    else if (old !== amount)
      amounts.push({ kind: "amount", name, amount, was: old });
  }
  const removed = original.ingredients
    .filter(({ name }) => !after.has(name))
    .map(({ name, amount }) => ({
      kind: "removed" as const,
      name,
      amount,
      was: null,
    }));

  const length = Math.max(original.steps.length, version.steps.length);
  let steps = 0;
  for (let index = 0; index < length; index++) {
    const a = original.steps[index];
    const b = version.steps[index];
    if (!a || !b || !sameStep(a, b)) steps++;
  }
  return { ingredients: [...added, ...removed, ...amounts], steps };
}
