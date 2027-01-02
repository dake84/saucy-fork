// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cookReply } from "./cook";
import {
  findDirections,
  importRecipe,
  readPhoto,
  refine,
  rewritePage,
  suggest,
} from "./plan";
import {
  parseDirectionsRequest,
  parseLinkRequest,
  parsePhoto,
  parseRefineRequest,
} from "./planning";
import type { Speech } from "./speech";

// Every request fails once it is recorded: only what is asked matters here.
const claude = vi.hoisted(() => ({ requests: [] as object[] }));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = {
      messages: {
        stream: (request: object) => {
          // A copy: the chat goes on changing its messages.
          claude.requests.push(structuredClone(request));
          return {
            on: () => {},
            finalMessage: async () => {
              throw new Error("Recorded");
            },
          };
        },
      },
    };
  },
}));

const caller = { apiKey: "test" };
const recipe = {
  title: "Soup",
  servings: 2,
  ingredients: [{ name: "Tomatoes", amount: "400 g" }],
  steps: [{ text: "Cook it.", uses: ["Tomatoes"] }],
};
const wanted = (language?: Speech) => ({
  items: ["Tomatoes"],
  buy: [],
  said: "",
  diet: "meat" as const,
  meals: "one" as const,
  portions: 2,
  useUp: false,
  today: "2027-01-02",
  language,
});
const direction = { title: "Curry", note: "mild" };

/** Each way of asking, as the kitchen app gets there. */
const ways: Record<string, (language?: Speech) => Promise<unknown>> = {
  photo: (language) =>
    readPhoto(caller, { mimeType: "image/jpeg", data: "/9j/AAAA", language }),
  link: (language) =>
    rewritePage(
      caller,
      { title: "Soup", markdown: "Cook tomatoes." },
      { url: "https://example.com/soup", diet: "meat", language },
      null,
    ),
  directions: (language) =>
    findDirections(
      caller,
      { ...wanted(language), text: null, shown: [], others: false },
      [],
      null,
    ),
  suggestion: (language) =>
    suggest(caller, { ...wanted(language), direction }, null),
  text: (language) =>
    importRecipe(
      caller,
      { text: "Tomato soup", pick: null },
      { ...wanted(language), direction },
      null,
    ),
  change: (language) =>
    refine(
      caller,
      {
        items: ["Tomatoes"],
        diet: "meat",
        suggestion: { minutes: 20, recipe, ideas: [] },
        wishes: [],
        wish: "Spicier",
        language,
      },
      null,
    ),
  chat: (language) =>
    cookReply(
      caller,
      {
        history: [{ role: "user", text: "Next" }],
        phase: "cooking",
        step: 0,
        notes: [],
        recipe,
        changed: false,
        proposal: null,
        timers: [],
        language,
      },
      () => {},
    ),
};

/** Prompt, schema, tools and content of the request, as one text. */
async function asked(way: string, language?: Speech) {
  await expect(ways[way](language)).rejects.toThrow("Recorded");
  return JSON.stringify(claude.requests.at(-1));
}
const systemOf = async (way: string, language?: Speech) => {
  await asked(way, language);
  return (claude.requests.at(-1) as { system: string }).system;
};

const GERMAN =
  /[äöüß]|\bGerman\b|\b(EL|TL)\b|Tasse|Prise|Bund|Gramm|Karotten|knusprig|ohne/i;

beforeEach(() => {
  claude.requests.length = 0;
});

describe("an English request", () => {
  it.each(Object.keys(ways))("has nothing German: %s", async (way) => {
    expect(await asked(way, "english")).not.toMatch(GERMAN);
  });

  it.each(["photo", "link", "directions", "suggestion", "text", "change"])(
    "measures in English units: %s",
    async (way) => {
      expect(await asked(way, "english")).toMatch(/tbsp, tsp, cup/);
    },
  );

  it.each(["photo", "link"])(
    "is answered in English without exception: %s",
    async (way) => {
      const system = await systemOf(way, "english");
      // Right after who is asked and what for.
      expect(system.indexOf("in English")).toBeLessThan(300);
      expect(system).toContain("whatever language");
      expect(system).not.toMatch(/\bunless\b|If there is no hint/);
    },
  );

  it("answers what the cook says in their language", async () => {
    for (const way of ["directions", "suggestion"]) {
      expect(await systemOf(way, "english")).toContain(
        "Write in the language of the cook's words.",
      );
    }
    expect(await systemOf("change", "english")).toContain(
      "the answer in the language of <wish>",
    );
    expect(await systemOf("chat", "english")).toContain(
      "Answer in the language the cook speaks, English by default.",
    );
  });
});

describe("the language of a request", () => {
  const sent = { language: "english" };
  const suggestion = { minutes: 20, recipe };

  it("is taken over by every route that writes with Claude", () => {
    const parsed = [
      parsePhoto({ ...sent, mimeType: "image/jpeg", data: "/9j/AAAA" }),
      parseLinkRequest({ ...sent, url: "https://example.com/a", diet: "meat" }),
      parseDirectionsRequest({
        ...wanted("english"),
        text: null,
        shown: [],
        others: false,
      }),
      parseRefineRequest({
        ...sent,
        items: [],
        diet: "meat",
        suggestion,
        wishes: [],
        wish: "Spicier",
      }),
    ];
    for (const request of parsed) expect(request).toMatchObject(sent);
  });
});

describe("a German request", () => {
  it.each([
    ["photo", "Karotten, 4"],
    ["photo", "unless the labels show that the cook lives with another"],
    ["link", "Write German, unless the page or the household is English."],
    ["directions", "knusprig und scharf"],
    ["suggestion", '2 EL\\" or \\"1 Prise'],
    ["suggestion", "vegan: ohne Käse"],
    ["suggestion", "If they give no hint, write German."],
    ["text", "If there is no hint, write German."],
    ["change", "the answer in the language of the recipe."],
    ["chat", '\\"Gramm\\", \\"Esslöffel\\"'],
    ["chat", "2½ EL"],
  ])("stays as it was: %s, %s", async (way, said) => {
    expect(await asked(way)).toContain(said);
    // Nothing sent counts the same as "german".
    expect(await asked(way, "german")).toBe(await asked(way));
  });
});
