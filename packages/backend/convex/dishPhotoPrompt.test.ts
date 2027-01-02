import { describe, expect, it } from "vitest";
import {
  buildDishPhotoPrompt,
  MAX_INGREDIENTS,
  parseProductPhotoInput,
  pickPhotoGround,
} from "./dishPhotoPrompt";

describe("dishPhotoPrompt", () => {
  it("builds a consistent studio prompt from ingredients without a user photo", () => {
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

    expect(prompt).toContain("EGG YOLK YELLOW (#ffc629)");
    expect(prompt).toContain("55-60 degrees");
    expect(prompt).toContain("Protein-Waffeln");
    expect(prompt).toContain("3 Stück Eier, 250 g Skyr, 100 g Haferflocken");
    expect(prompt).toContain("NO text, NO logos, NO watermarks");
    expect(prompt).not.toContain("Reference photo preservation");
  });

  it("instructs the model to preserve the user's real dish when a photo is provided", () => {
    const prompt = buildDishPhotoPrompt({
      title: "Sichuan-Style Döner",
      ingredients: [{ name: "Rindfleisch" }, { name: "Räuchertofu" }],
      ground: "chilli",
      hasUserPhoto: true,
    });

    expect(prompt).toContain("Reference photo preservation");
    expect(prompt).toContain("Keep the user's actual cooked dish");
    expect(prompt).toContain("CHILLI RED (#c81d1f)");
    expect(prompt).toContain("Rindfleisch, Räuchertofu");
  });

  it("builds a transparent cutout prompt for GPT Image and a cyan chroma-key prompt for Nano Banana", () => {
    const transparent = buildDishPhotoPrompt({
      title: "Shakshuka",
      ingredients: [{ name: "Tomaten" }, { name: "Eier", amount: "3" }],
      ground: "yolk",
      hasUserPhoto: false,
      mode: "transparent",
    });

    expect(transparent).toContain("55-60 degrees");
    expect(transparent).toContain("completely transparent background");
    expect(transparent).toContain("NO cast shadow on the background");
    expect(transparent).not.toContain("EGG YOLK YELLOW (#ffc629)");
    expect(transparent).toContain("Shakshuka");

    const chromakey = buildDishPhotoPrompt({
      title: "Shakshuka",
      ingredients: [{ name: "Tomaten" }, { name: "Eier", amount: "3" }],
      ground: "yolk",
      hasUserPhoto: false,
      mode: "chromakey",
    });

    expect(chromakey).toContain("55-60 degrees");
    expect(chromakey).toContain("#00D4FF");
    expect(chromakey).toContain("NO cast shadow on the cyan background");
    expect(chromakey).not.toContain("EGG YOLK YELLOW (#ffc629)");
  });

  it("picks a deterministic Saucy Fork ground from a seed", () => {
    const a = pickPhotoGround("Protein-Waffeln");
    const b = pickPhotoGround("Protein-Waffeln");
    expect(a).toBe(b);
    expect(["yolk", "chilli", "white"]).toContain(a);
  });

  it("validates and bounds product photo inputs", () => {
    expect(
      parseProductPhotoInput({
        title: "  Moussaka  ",
        ingredients: ["Auberginen", { name: "Kartoffeln", amount: "500 g" }],
        ground: "white",
        recipeId: "soup1",
      }),
    ).toEqual({
      title: "Moussaka",
      ingredients: [
        { name: "Auberginen" },
        { name: "Kartoffeln", amount: "500 g" },
      ],
      ground: "white",
      recipeId: "soup1",
    });

    // No photo is made or stored without a recipe that gets it.
    expect(parseProductPhotoInput({ ingredients: ["Eier"] })).toBeNull();

    expect(
      parseProductPhotoInput({ ingredients: [], recipeId: "soup1" }),
    ).toBeNull();
    expect(
      parseProductPhotoInput({
        ingredients: Array.from({ length: MAX_INGREDIENTS + 1 }, (_, i) => ({
          name: `Zutat ${i}`,
        })),
        recipeId: "soup1",
      }),
    ).toBeNull();
    expect(
      parseProductPhotoInput({
        ingredients: [{ name: "Eier" }],
        ground: "ink",
        recipeId: "soup1",
      }),
    ).toBeNull();
    expect(
      parseProductPhotoInput({
        ingredients: [{ name: "Eier" }],
        ground: "purple",
        recipeId: "soup1",
      }),
    ).toBeNull();
  });
});
