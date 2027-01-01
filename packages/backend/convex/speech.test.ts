import { describe, expect, it } from "vitest";
import { sampleRecipe } from "./sampleRecipe";
import {
  amountsAloud,
  languageCode,
  languageExtra,
  LINES,
  recognitionLanguages,
  speechOf,
  viewerSpeech,
  voiceSettings,
} from "./speech";

describe("who hears what", () => {
  it("is German for the owner and a German browser, whatever the recipe", () => {
    for (const viewer of [
      viewerSpeech(true, "en-US"),
      viewerSpeech(false, "de-DE"),
      viewerSpeech(false, "de"),
    ]) {
      expect(viewer).toBe("german");
      for (const recipe of ["en", "de", "fr", undefined]) {
        expect(speechOf(recipe, viewer)).toBe("german");
      }
    }
  });

  it("is the language of the shown recipe for everyone else", () => {
    const viewer = viewerSpeech(false, "en-US");
    expect(viewer).toBe("english");
    expect(viewerSpeech(false, "fr-FR")).toBe("english");
    expect(speechOf("en", viewer)).toBe("english");
    // No translation, so the German original is on screen.
    expect(speechOf("de", viewer)).toBe("german");
    expect(speechOf("de-CH", viewer)).toBe("german");
    expect(speechOf(undefined, viewer)).toBe("english");
  });
});

describe("the language kept with a recipe", () => {
  it("is read back as the language that was spoken", () => {
    for (const speech of ["german", "english"] as const) {
      expect(speechOf(languageCode(speech), "english")).toBe(speech);
    }
  });
});

describe("what goes to AssemblyAI", () => {
  it("is an English voice and preference for English", () => {
    expect(voiceSettings("english")).toEqual({
      voice_id: "aai-kyla",
      model_id: "assemblyai-tts-1-1",
      language: "english",
    });
    expect(recognitionLanguages("english")).toBe('["en"]');
    expect(languageExtra("english")).toEqual({ language: "english" });
  });

  it("stays as it was for German", () => {
    expect(voiceSettings("german")).toEqual({
      voice_id: "aai-ilja",
      model_id: "assemblyai-tts-1-1",
      language: "german",
    });
    expect(recognitionLanguages("german")).toBe('["de"]');
    expect(languageExtra("german")).toEqual({});
  });
});

describe("what the app says by itself", () => {
  it("names the dishes in English", () => {
    expect(LINES.english.directions(["Soup"], ["Salad"], false)).toBe(
      "These would fit: Soup. Or something new: Salad. What are you in the mood for?",
    );
  });

  it("keeps naming them in German", () => {
    expect(LINES.german.directions(["Suppe"], ["Salat"], true)).toBe(
      "Von dir passt: Suppe. Oder neu: Salat. Worauf hast du Lust?",
    );
  });

  it("reads units as words", () => {
    const recipe = {
      title: "Soup",
      servings: 2,
      ingredients: [
        { name: "flour", amount: "200 g" },
        { name: "oil", amount: "1 tbsp" },
        { name: "salt", amount: "1½ tsp" },
        { name: "sugar", amount: "11 tsp" },
        { name: "garlic", amount: "2 cloves" },
      ],
      steps: [
        { text: "Mix.", uses: ["flour", "oil", "salt", "sugar", "garlic"] },
      ],
    };
    expect(amountsAloud(recipe, 0, "english")).toBe(
      "200 grams flour, 1 tablespoon oil, 1½ teaspoons salt, 11 teaspoons sugar, 2 cloves garlic",
    );
    expect(amountsAloud(sampleRecipe, 1, "german")).toBe(
      "2 Esslöffel Sojasoße, 1 Esslöffel Reisessig, 1 Esslöffel Lao Gan Ma",
    );
  });
});
