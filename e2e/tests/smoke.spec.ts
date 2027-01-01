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

test("the kitchen app asks a stranger to sign in", async ({ page }) => {
  await page.goto("/kitchen/");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expectNoSidewaysScrolling(page);
});
