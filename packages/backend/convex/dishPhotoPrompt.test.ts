import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildDishPhotoPrompt,
  MAX_INGREDIENTS,
  parseProductPhotoInput,
  pickPhotoGround,
} from "./dishPhotoPrompt";

void describe("dishPhotoPrompt", () => {
  void it("builds a consistent studio prompt from ingredients without a user photo", () => {
    const prompt = buildDishPhotoPrompt({
      title: "Protein-Waffeln",
      ingredients: [
        { name: "Eier", amount: "3 Stück" },
        { name: "Skyr", amount: "250 g" },
        { name: "Haferflocken", amount: "100 g" },
      ],
      ground: "yolk",
      hasUserPhoto: false,
    });

    assert.match(prompt, /EGG YOLK YELLOW \(#ffc629\)/);
    assert.match(prompt, /45-degree/);
    assert.match(prompt, /Protein-Waffeln/);
    assert.match(prompt, /3 Stück Eier, 250 g Skyr, 100 g Haferflocken/);
    assert.match(prompt, /NO text, NO logos, NO watermarks/);
    assert.doesNotMatch(prompt, /Reference photo preservation/);
  });

  void it("instructs Nano Banana to preserve the user's real dish when a photo is provided", () => {
    const prompt = buildDishPhotoPrompt({
      title: "Sichuan-Style Döner",
      ingredients: [{ name: "Rindfleisch" }, { name: "Räuchertofu" }],
      ground: "chilli",
      hasUserPhoto: true,
    });

    assert.match(prompt, /Reference photo preservation/);
    assert.match(prompt, /Keep the user's actual cooked dish/);
    assert.match(prompt, /CHILLI RED \(#c81d1f\)/);
    assert.match(prompt, /Rindfleisch, Räuchertofu/);
  });

  void it("picks a deterministic Saucy Fork ground from a seed", () => {
    const a = pickPhotoGround("Protein-Waffeln");
    const b = pickPhotoGround("Protein-Waffeln");
    assert.equal(a, b);
    assert.ok(["yolk", "chilli", "ink", "white"].includes(a));
  });

  void it("validates and bounds product photo inputs", () => {
    assert.deepEqual(
      parseProductPhotoInput({
        title: "  Moussaka  ",
        ingredients: ["Auberginen", { name: "Kartoffeln", amount: "500 g" }],
        ground: "ink",
      }),
      {
        title: "Moussaka",
        ingredients: [
          { name: "Auberginen" },
          { name: "Kartoffeln", amount: "500 g" },
        ],
        ground: "ink",
        recipeId: undefined,
      },
    );

    assert.equal(parseProductPhotoInput({ ingredients: [] }), null);
    assert.equal(
      parseProductPhotoInput({
        ingredients: Array.from({ length: MAX_INGREDIENTS + 1 }, (_, i) => ({
          name: `Zutat ${i}`,
        })),
      }),
      null,
    );
    assert.equal(
      parseProductPhotoInput({
        ingredients: [{ name: "Eier" }],
        ground: "purple",
      }),
      null,
    );
  });
});
