/** The sample recipe in the language of who looks at the kitchen app. */
import { expect, test as base, type Page } from "@playwright/test";
import {
  englishSampleRecipe,
  sampleRecipe,
} from "../../packages/backend/convex/sampleRecipe";
import { fakeBackend } from "./fake";

const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, run) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await run(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

const GERMAN = /Sichuan-Nudeln|Weißkohl|Räuchertofu/;

/** The published dishes as `site.cookbook` answers them. */
const cookbook = (...dishes: { title: string; words: string[] }[]) => ({
  "site:cookbook": dishes.map((dish, index) => ({
    _id: `dish${index}`,
    servings: 2,
    rating: null,
    firstIngredients: ["noodles"],
    ...dish,
  })),
});

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name });

for (const [locale, title, published] of [
  ["en-US", englishSampleRecipe.title, "Sichuan noodles"],
  ["de-DE", sampleRecipe.title, sampleRecipe.title],
]) {
  test.describe(`a guest with a ${locale} browser`, () => {
    test.use({ locale });

    test("finds the sample once, published or not", async ({ page }) => {
      await fakeBackend(page, { guest: true, published: cookbook() });
      await page.goto("/kitchen/");
      await expect(button(page, title)).toHaveCount(1);
      await expect(button(page, "The sample recipe")).toHaveCount(1);
    });

    test("does not get it next to the same published dish", async ({
      page,
    }) => {
      await fakeBackend(page, {
        guest: true,
        // Translated by the AI, with the title it was written with.
        published: cookbook({
          title: published,
          words: [published, sampleRecipe.title],
        }),
      });
      await page.goto("/kitchen/");
      await expect(button(page, published)).toHaveCount(1);
      await expect(page.getByText("The sample recipe")).toHaveCount(0);
      await expect(button(page, /Sichuan/)).toHaveCount(1);
    });
  });
}

test.describe("an English browser", () => {
  test.use({ locale: "en-US" });

  test("cooks the sample in English, voice and recognition too", async ({
    page,
  }) => {
    // A microphone that hears nothing.
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () =>
        new AudioContext().createMediaStreamDestination().stream;
    });
    await fakeBackend(page, { guest: true, published: cookbook() });
    const spoken: { text: string; language?: string }[] = [];
    await page.route(/\/api\/speak$/, (route) => {
      spoken.push(route.request().postDataJSON());
      return route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        body: Buffer.alloc(4800),
      });
    });
    await page.route(/\/api\/token/, (route) =>
      route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        json: { token: "t", seconds: 60, expiresIn: 60, left: 120 },
      }),
    );
    let recognition = "";
    await page.routeWebSocket(/streaming\.assemblyai\.com/, (socket) => {
      recognition = socket.url();
    });

    await page.goto("/kitchen/?recipe=sample&talk");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      englishSampleRecipe.title,
    );
    await expect(page.getByText(GERMAN)).toHaveCount(0);
    await button(page, /^Start talking$/).click();
    await expect.poll(() => recognition).not.toBe("");
    expect(new URL(recognition).searchParams.get("language_codes")).toBe(
      '["en"]',
    );
    await expect.poll(() => spoken.length).toBeGreaterThan(0);
    for (const { text, language } of spoken) {
      expect(language).toBe("english");
      expect(text).not.toMatch(GERMAN);
    }
  });

  test("goes on in English with a German cooking it had kept", async ({
    page,
  }) => {
    await page.addInitScript((recipe) => {
      if (localStorage.getItem("cooking-here")) return;
      const session = {
        id: "kept",
        phase: "cooking",
        step: 3,
        recipeId: null,
        language: "de",
        original: recipe,
        recipe,
        changes: 0,
        marked: [],
        proposal: null,
        timers: [
          {
            id: "t",
            label: "Kohl",
            endsAt: Date.now() + 600_000,
            announced: false,
          },
        ],
        notes: ["More pepper"],
        draft: null,
        storedAt: Date.now(),
      };
      localStorage.setItem("cooking-here", JSON.stringify(session));
      localStorage.setItem(
        "saved-here",
        JSON.stringify({ notes: { sample: ["Less salt"] } }),
      );
    }, sampleRecipe);
    // Signed out, so a visitor: nothing of this needs an account.
    await page.goto("/kitchen/");
    await expect(button(page, /Continue cooking/)).toContainText(
      `${englishSampleRecipe.title}, step 4 of 6`,
    );
    await expect(page.getByText("Less salt")).toBeVisible();
    await expect(page.getByText(GERMAN)).toHaveCount(0);
    await button(page, /Continue cooking/).click();
    await expect(page.getByText("Step 4 of 6")).toBeVisible();
    await expect(
      page.getByText(englishSampleRecipe.steps[3].text),
    ).toBeVisible();
    await expect(page.getByRole("list", { name: "Timers" })).toContainText(
      "Cabbage",
    );
    await expect(page.getByText(GERMAN)).toHaveCount(0);
  });
});
