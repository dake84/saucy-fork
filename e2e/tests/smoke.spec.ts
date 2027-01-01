/** The ways through both apps that must never break. */
import { expect, test as base, type Page } from "@playwright/test";

const test = base.extend<{ clean: void }>({
  // Every test fails on a console error and on a call to any other server:
  // nothing here may reach a sign-in or a paid service.
  clean: [
    async ({ context, page, baseURL }, run) => {
      const problems: string[] = [];
      const local = new URL(baseURL!).hostname;
      await context.route(
        (url) => url.hostname !== local,
        (route) => {
          problems.push(`outside call: ${route.request().url()}`);
          return route.abort();
        },
      );
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (message) => {
        if (message.type() !== "error") return;
        problems.push(`${message.text()} ${message.location().url}`);
      });
      await run();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

/** A phone widens its layout to fit what overflows, so compare with the screen. */
async function expectNoSidewaysScrolling(page: Page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width, "sideways scrolling").toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
}

const dish = (page: Page, name: string) =>
  page.getByRole("heading", { level: 2, name });

test("find a dish by its tag, open it and go back", async ({ page }) => {
  await page.goto("/");
  await expect(dish(page, "Tomato soup")).toBeVisible();
  await expect(dish(page, "Mushroom risotto")).toBeVisible();
  await expectNoSidewaysScrolling(page);

  const tags = page.getByRole("group", { name: "Filter by tag" });
  await tags.getByRole("button", { name: "soup" }).click();
  await expect(page).toHaveURL(/\?tag=soup$/);
  await expect(dish(page, "Tomato soup")).toBeVisible();
  await expect(dish(page, "Mushroom risotto")).toBeHidden();
  await expectNoSidewaysScrolling(page);

  await page.getByRole("link", { name: "Tomato soup" }).click();
  const title = page.getByRole("heading", { level: 1, name: "Tomato soup" });
  await expect(title).toBeVisible();
  const ingredients = page.getByRole("region", { name: /ingredients/ });
  await expect(ingredients).toContainText("For 3 servings");
  await expect(ingredients).toContainText("800 g");
  await expect(page.getByRole("region", { name: "Steps" })).toContainText(
    "Simmer the tomatoes",
  );
  // To the dish in the kitchen app, not straight into cook mode.
  await expect(page.getByRole("link", { name: "Cook this" })).toHaveAttribute(
    "href",
    /^\/kitchen\/\?read=\w+$/,
  );
  await expectNoSidewaysScrolling(page);

  await page.goBack();
  await expect(page).toHaveURL(/\?tag=soup$/);
  await expect(dish(page, "Tomato soup")).toBeVisible();
  await expect(dish(page, "Mushroom risotto")).toBeHidden();
});

test("open a recipe by its address and leave for all dishes", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Mushroom risotto" }).click();
  await expect(page).toHaveURL(/\/recipe\/\w+$/);

  // Loads the address anew, as from a shared link.
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: "Mushroom risotto" }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Steps" })).toBeVisible();
  await expectNoSidewaysScrolling(page);

  await page.getByRole("link", { name: "All dishes" }).click();
  await expect(dish(page, "Tomato soup")).toBeVisible();
  await expect(dish(page, "Mushroom risotto")).toBeVisible();
});

test.describe("with a German browser", () => {
  test.use({ locale: "de-DE" });

  test("switch the site and the recipe between German and English", async ({
    page,
  }) => {
    const html = page.locator("html");
    await page.goto("/");
    await expect(html).toHaveAttribute("lang", "de");
    await expect(dish(page, "Tomatensuppe")).toBeVisible();
    await expect(
      page.getByRole("group", { name: "Nach Tag filtern" }),
    ).toContainText("Suppe");
    await expectNoSidewaysScrolling(page);

    await page.getByRole("link", { name: "Tomatensuppe" }).click();
    const title = page.getByRole("heading", { level: 1 });
    await expect(title).toHaveText("Tomatensuppe");
    await expect(page.getByRole("region", { name: "Schritte" })).toContainText(
      "Zwiebel im Olivenöl anbraten.",
    );
    await expect(page.getByRole("link", { name: "Nachkochen" })).toBeVisible();
    await expectNoSidewaysScrolling(page);

    // One choice for both, and the focus stays on it.
    const german = page.getByRole("combobox", { name: "Sprache" });
    await german.focus();
    await german.selectOption("en");
    const english = page.getByRole("combobox", { name: "Language" });
    await expect(english).toBeFocused();
    await expect(html).toHaveAttribute("lang", "en");
    await expect(title).toHaveText("Tomato soup");
    await expect(page.getByRole("region", { name: "Steps" })).toContainText(
      "Fry the onion in the olive oil.",
    );
    await expect(page.getByRole("link", { name: "Cook this" })).toBeVisible();
    await expectNoSidewaysScrolling(page);

    // The choice wins over the browser from now on.
    await page.reload();
    await expect(title).toHaveText("Tomato soup");
    await expect(html).toHaveAttribute("lang", "en");

    await english.selectOption("de");
    await expect(title).toHaveText("Tomatensuppe");
    await page.reload();
    await expect(title).toHaveText("Tomatensuppe");
    await expect(
      page.getByRole("link", { name: "Alle Gerichte" }),
    ).toBeVisible();
  });

  test("a language the site no longer offers becomes English", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem("saucy-fork:lang", "fr"),
    );
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(dish(page, "Tomato soup")).toBeVisible();
  });
});

test("cook a recipe without an account: steps and timers, no voice or AI", async ({
  page,
}) => {
  // Whatever could cost money goes through the HTTP routes or a socket. The
  // routes are on the backend's port, which is not the one of the apps.
  const paid: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/^\/api\/[a-z-]+$/.test(pathname)) paid.push(pathname);
  });
  page.on("websocket", (socket) => {
    if (/assemblyai/.test(socket.url())) paid.push(socket.url());
  });

  await page.goto("/");
  await page.getByRole("link", { name: "Tomato soup" }).click();
  await page.getByRole("link", { name: "Cook this" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Tomato soup" }),
  ).toBeVisible();
  await expect(page.getByText("Sign in to talk with")).toBeVisible();
  await expect(page.getByRole("button", { name: "Talk" })).toHaveCount(0);
  await expectNoSidewaysScrolling(page);

  await page.getByRole("button", { name: /^Start timer: Soup/ }).click();
  await expect(page.getByRole("list", { name: "Timers" })).toContainText(
    "Soup",
  );

  await page.getByRole("button", { name: "Step by step" }).click();
  await page.getByRole("button", { name: "Start step by step" }).click();
  await expect(page.getByText("Step 1 of 2")).toBeVisible();
  await expect(page.getByText("Fry the onion in the olive oil.")).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Step 2 of 2")).toBeVisible();
  await expect(page.getByRole("list", { name: "Timers" })).toContainText(
    "Soup",
  );
  await expect(page.getByRole("button", { name: /microphone/i })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: "Type instead" })).toHaveCount(
    0,
  );
  await expectNoSidewaysScrolling(page);

  // What is noted at the end stays in this browser, also after a reload.
  await page.getByRole("button", { name: "Finish" }).click();
  await page.getByLabel("Note for next time").fill("Less salt");
  await page.getByRole("button", { name: "Note", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved in this browser only.")).toBeVisible();
  await page.getByRole("button", { name: "Back to the recipe" }).click();
  await page.goBack();
  await page.reload();
  await expect(page.getByText("Less salt")).toBeVisible();
  await page.getByRole("button", { name: /^Delete these notes/ }).click();
  await expect(page.getByText("Less salt")).toHaveCount(0);

  expect(paid).toEqual([]);
});

test("the kitchen app offers a stranger the recipes and a sign-in", async ({
  page,
}) => {
  await page.goto("/kitchen/");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(dish(page, "Recipes to cook")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tomato soup" })).toBeVisible();
  await expect(page.getByRole("button", { name: /microphone/i })).toHaveCount(
    0,
  );
  await expectNoSidewaysScrolling(page);
});

for (const [locale, title, step] of [
  ["en-US", "Potato fritters", "Grate the potatoes and fry them in the oil."],
  ["de-DE", "Kartoffelpuffer", "Kartoffeln reiben und im Öl ausbacken."],
]) {
  test.describe(`a stranger with a ${locale} browser`, () => {
    test.use({ locale });

    test("reads and cooks a German recipe in the kitchen app", async ({
      page,
    }) => {
      await page.goto("/kitchen/");
      await page.getByRole("button", { name: title }).click();
      await expect(
        page.getByRole("heading", { level: 1, name: title }),
      ).toBeVisible();
      await expect(page.getByText(step)).toBeVisible();
      await page.getByRole("button", { name: "Step by step" }).click();
      await page.getByRole("button", { name: "Start step by step" }).click();
      await expect(page.getByText("Step 1 of 1")).toBeVisible();
      await expect(page.getByText(step)).toBeVisible();
      await expectNoSidewaysScrolling(page);
    });
  });
}

test("the owner's unfinished cooking is not shown once signed out", async ({
  page,
}) => {
  // What the owner's kitchen left in this browser.
  await page.addInitScript(() => {
    const recipe = {
      title: "The owner's dish",
      servings: 2,
      ingredients: [{ name: "rice", amount: "200 g" }],
      steps: [{ text: "Cook the rice.", uses: ["rice"] }],
    };
    const session = {
      id: "left-behind",
      phase: "cooking",
      step: 0,
      recipeId: null,
      original: recipe,
      recipe,
      timers: [],
      notes: ["A private note"],
      storedAt: Date.now(),
    };
    localStorage.setItem("cooking", JSON.stringify(session));
  });
  await page.goto("/kitchen/");
  await expect(dish(page, "Recipes to cook")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Continue cooking/ }),
  ).toHaveCount(0);
  await page.goto("/kitchen/?recipe=sample");
  await expect(
    page.getByRole("button", { name: "Step by step" }),
  ).toBeVisible();
  await expect(page.getByText("The owner's dish")).toHaveCount(0);
});
