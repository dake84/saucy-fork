// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { parseRecipe } from "./cooking";
import {
  englishSampleRecipe,
  inSampleLanguage,
  isSampleDish,
  sampleFor,
  sampleRecipe,
} from "./sampleRecipe";
import schema from "./schema";
import {
  recognitionLanguages,
  speechOf,
  viewerSpeech,
  voiceSettings,
} from "./speech";

const modules = import.meta.glob("./**/*.*s");

const english = viewerSpeech(false, "en-US");

describe("the sample recipe in two languages", () => {
  it("is German for the owner and German browsers, else English", () => {
    for (const viewer of [
      viewerSpeech(true, "en-US"),
      viewerSpeech(false, "de-DE"),
    ]) {
      expect(sampleFor(viewer)).toBe(sampleRecipe);
    }
    expect(sampleFor(english)).toBe(englishSampleRecipe);
  });

  it("is the same dish: amounts, steps and timers", () => {
    expect(parseRecipe(englishSampleRecipe)).not.toBeNull();
    const shape = ({ servings, ingredients, steps }: typeof sampleRecipe) => {
      const names = ingredients.map(({ name }) => name);
      return {
        servings,
        amounts: ingredients.map(({ amount }) =>
          amount
            .replace("Zehen", "cloves")
            .replace("EL", "tbsp")
            .replace("TL", "tsp"),
        ),
        steps: steps.map(({ uses, timer }) => ({
          uses: uses.map((name) => names.indexOf(name)),
          minutes: timer?.minutes,
        })),
      };
    };
    expect(shape(englishSampleRecipe)).toEqual(shape(sampleRecipe));
  });

  it("goes to AssemblyAI with an English voice and preference", () => {
    // The app gives the shown sample the language of who looks at it.
    const speech = speechOf("en", english);
    expect(voiceSettings(speech)).toMatchObject({
      voice_id: "aai-kyla",
      language: "english",
    });
    expect(recognitionLanguages(speech)).toBe('["en"]');
  });
});

describe("a cooking of the sample kept in the browser", () => {
  const kept = {
    recipeId: null as string | null,
    language: "de",
    step: 4,
    notes: ["Mehr Pfeffer"],
    original: sampleRecipe,
    recipe: sampleRecipe,
    proposal: { some: "change" },
    timers: [
      { id: "a", label: "Kohl", endsAt: 1 },
      { id: "b", label: "Reis", endsAt: 2 },
    ],
  };

  it("goes on in English where it was", () => {
    expect(inSampleLanguage(kept, "english")).toEqual({
      ...kept,
      language: "en",
      original: englishSampleRecipe,
      recipe: englishSampleRecipe,
      proposal: null,
      timers: [
        { id: "a", label: "Cabbage", endsAt: 1 },
        { id: "b", label: "Reis", endsAt: 2 },
      ],
    });
  });

  it("stays as it is for German, and with changes or of another recipe", () => {
    expect(inSampleLanguage(kept, "german")).toBe(kept);
    const changed = { ...kept, recipe: { ...sampleRecipe, servings: 4 } };
    expect(inSampleLanguage(changed, "english")).toBe(changed);
    const other = { ...kept, recipeId: "abc" };
    expect(inSampleLanguage(other, "english")).toBe(other);
  });
});

describe("the sample among the published dishes", () => {
  it("is found under its translated title, in either language", async () => {
    const t = convexTest(schema, modules);
    const { ingredients, steps } = englishSampleRecipe;
    await t.run((ctx) =>
      ctx.db.insert("recipes", {
        ...sampleRecipe,
        owner: "owner",
        tags: [],
        visibility: "public",
        language: "de",
        // A translation by the AI, which words the title its own way.
        translations: { en: { title: "Sichuan noodles", ingredients, steps } },
      }),
    );
    for (const args of [{}, { lang: "en" }]) {
      const dishes = await t.query(api.site.cookbook, args);
      expect(dishes.filter(({ words }) => isSampleDish(words))).toHaveLength(1);
    }
    expect(isSampleDish(["Suppe", "Tomaten"])).toBe(false);
  });
});
