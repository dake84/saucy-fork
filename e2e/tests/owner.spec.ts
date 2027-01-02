/**
 * The owner's kitchen follows what another device saves. What the queries
 * answer is tested in the backend.
 */
import { expect, test as base, type Page } from "@playwright/test";
import { dish, fakeBackend, kitchen, recipe } from "./fake";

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

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name });

test("dishes and a recipe follow another device without a reload", async ({
  page,
}) => {
  const backend = await fakeBackend(page);
  await page.goto("/kitchen/");
  await expect(page.getByRole("button", { name: "Tomato soup" })).toBeVisible();
  backend.save("owner:dishes", { dishes: [dish("Lentil soup")] });
  await expect(page.getByRole("button", { name: "Lentil soup" })).toBeVisible();

  await page.getByRole("button", { name: "Lentil soup" }).click();
  await expect(heading(page, "Tomato soup")).toBeVisible();
  backend.save("owner:recipe", { recipe: recipe("Bean soup") });
  await expect(heading(page, "Bean soup")).toBeVisible();
  expect(backend.routes).toEqual([]);
});

test("settings follow another device, but not over what is being typed", async ({
  page,
}) => {
  const backend = await fakeBackend(page);
  await page.goto("/kitchen/?settings");
  const field = page.getByRole("textbox");
  await expect(field).toHaveValue("Two of us");
  backend.save("owner:household", kitchen("Three of us"));
  await expect(field).toHaveValue("Three of us");

  await field.fill("Three of us, no fish");
  const name = page.getByRole("checkbox");
  backend.save("owner:household", {
    ...kitchen("Four of us"),
    settings: { ...kitchen("Four of us").settings, showName: true },
  });
  // What was not touched follows, the typed text stays.
  await expect(name).toBeChecked();
  await expect(field).toHaveValue("Three of us, no fish");
  await expect(page.getByRole("button", { name: "Save" })).toBeVisible();

  // Once it is saved, the field follows again.
  backend.save("owner:household", kitchen("Three of us, no fish"));
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  backend.save("owner:household", kitchen("Five of us"));
  await expect(field).toHaveValue("Five of us");
  expect(backend.routes).toEqual([]);
});

test("a backend without the queries still shows everything", async ({
  page,
}) => {
  const backend = await fakeBackend(page, { queries: false });
  await page.goto("/kitchen/");
  await page.getByRole("button", { name: "Tomato soup" }).click();
  await expect(page.getByText("Cook it.")).toBeVisible();
  await page.goto("/kitchen/?settings");
  await expect(page.getByRole("textbox")).toHaveValue("Two of us");
  expect(new Set(backend.routes)).toEqual(
    new Set(["dishes", "recipe", "details", "household"]),
  );
});
