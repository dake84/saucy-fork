/** Every request of the kitchen app to Claude says who asks in English. */
import { expect, test, type Page } from "@playwright/test";
import { fakeBackend, kitchen, recipe } from "./fake";

const cors = { "Access-Control-Allow-Origin": "*" };
/** A German one that this browser keeps, without a translation. */
const german = {
  recipes: [
    {
      id: "local_suppe",
      minutes: 20,
      parentId: null,
      language: "de",
      recipe: {
        title: "Tomatensuppe",
        servings: 2,
        ingredients: [{ name: "Tomaten", amount: "400 g" }],
        steps: [{ text: "Alles kochen.", uses: ["Tomaten"] }],
      },
    },
  ],
};
const suggestion = {
  minutes: 20,
  recipe: recipe("Tomato soup"),
  ideas: ["Spicier"],
};
const pixel =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const answers: Record<string, object> = {
  look: ["Tomatoes"],
  directions: {
    items: ["Tomatoes"],
    matches: [],
    directions: [{ title: "Soup", note: "warm", minutes: 20 }],
    decided: false,
    season: [],
    leftovers: [],
    enoughFor: null,
    wishes: [],
  },
  suggest: [suggestion],
  refine: { answer: "Done.", suggestion: null },
  adapt: suggestion,
  "household/save": kitchen("Two of us").settings,
  "import-link": { choices: [], suggestion },
};

/** What was sent to the routes that ask Claude: the route and the language. */
async function listen(page: Page, chat: object[] = [{ type: "done" }]) {
  const sent: string[] = [];
  await page.route(/\/api\/links$/, (route) =>
    route.fulfill({ headers: cors, json: { available: true } }),
  );
  await page.route(
    /\/api\/(look|directions|suggest|import-link|refine|adapt|chat|household\/save)$/,
    (route) => {
      const name = new URL(route.request().url()).pathname.slice(5);
      const { language } = route.request().postDataJSON();
      sent.push(`${name} ${language}`);
      return name === "chat"
        ? route.fulfill({
            headers: cors,
            body: chat.map((event) => `${JSON.stringify(event)}\n`).join(""),
          })
        : route.fulfill({ headers: cors, json: answers[name] });
    },
  );
  return sent;
}

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name });

for (const [locale, language] of [
  ["en-US", "english"],
  // The backend takes German when nothing is said.
  ["de-DE", "undefined"],
]) {
  test.describe(`a guest with a ${locale} browser`, () => {
    test.use({ locale });

    test.beforeEach(async ({ page }) => {
      await fakeBackend(page, {
        guest: true,
        published: { "site:cookbook": [] },
      });
      await page.addInitScript(
        (kept) => localStorage.setItem("saved-here", JSON.stringify(kept)),
        german,
      );
    });

    test("says its language when planning", async ({ page }) => {
      const sent = await listen(page);
      await page.goto("/kitchen/?settings");
      await page.getByRole("textbox").fill("Two of us");
      await button(page, "Save").click();
      await expect.poll(() => sent).toEqual([`household/save ${language}`]);

      await page.goto("/kitchen/");
      await page.locator('input[type="file"]').setInputFiles({
        name: "fridge.png",
        mimeType: "image/png",
        buffer: Buffer.from(pixel, "base64"),
      });
      // The photo is followed by a search.
      await button(page, /Soup/).click();
      await button(page, "Type a wish").click();
      await page.getByLabel("Message to the sous-chef").fill("Spicier");
      await button(page, "Send").click();
      await expect.poll(() => sent).toContain(`refine ${language}`);
      expect(sent.slice(1)).toEqual(
        ["look", "directions", "suggest", "refine"].map(
          (name) => `${name} ${language}`,
        ),
      );
    });

    test("says its language for a new recipe", async ({ page }) => {
      const sent = await listen(page);
      await page.goto("/kitchen/?write");
      await page.getByRole("textbox").fill("Tomato soup");
      await button(page, "Write the recipe").click();
      await expect.poll(() => sent).toEqual([`suggest ${language}`]);
    });

    test("says its language for a link", async ({ page }) => {
      const sent = await listen(page);
      await page.goto("/kitchen/?write");
      await page.getByRole("textbox").fill("https://example.com/suppe");
      await button(page, "Write the recipe").click();
      await expect.poll(() => sent).toEqual([`import-link ${language}`]);
    });

    test("keeps a leftover idea in the language it asked in", async ({
      page,
    }) => {
      // The closing talk starts, brings an idea and ends.
      await listen(page, [
        { type: "finish" },
        { type: "draft", recipe: recipe("Leftover soup") },
        { type: "finish" },
        { type: "done" },
      ]);
      await page.goto("/kitchen/?recipe=local_suppe&steps");
      await button(page, "Start step by step").click();
      await button(page, "Type instead").click();
      await page.getByLabel("Message to the sous-chef").fill("That was it");
      await button(page, "Send").click();
      await expect
        .poll(() =>
          page.evaluate(() => {
            const kept = JSON.parse(localStorage.getItem("saved-here")!) as {
              recipes: { id: string; language?: string }[];
            };
            return kept.recipes.find(({ id }) => id.endsWith("_idea"))
              ?.language;
          }),
        )
        .toBe(locale.slice(0, 2));
    });

    test("says its language at a German recipe", async ({ page }) => {
      const sent = await listen(page);
      await page.goto("/kitchen/?read=local_suppe");
      await button(page, "Adapt").click();
      await expect.poll(() => sent).toEqual([`adapt ${language}`]);
      // A wish for the German draft: the dish does not decide who asks.
      await page.getByLabel("Message to the sous-chef").fill("Spicier");
      await button(page, "Send").click();
      await expect.poll(() => sent.at(-1)).toBe(`refine ${language}`);

      await page.goto("/kitchen/?recipe=local_suppe&steps");
      await button(page, "Start step by step").click();
      await button(page, "Type instead").click();
      await page.getByLabel("Message to the sous-chef").fill("How long?");
      await button(page, "Send").click();
      await expect.poll(() => sent.at(-1)).toBe(`chat ${language}`);
    });
  });
}
