/**
 * The owner cooks with a phone and a tablet: two browsers, one fake server.
 */
import {
  expect,
  test,
  type Browser,
  type Page,
  type TestInfo,
} from "@playwright/test";
import { cookingServer, fakeBackend } from "./fake";

/** What the server holds of a saved dish with a timer that still runs. */
function savedWithTimer(server: ReturnType<typeof cookingServer>) {
  const recipe = {
    title: "Reis",
    servings: 2,
    ingredients: [],
    steps: [{ text: "Kochen.", uses: [] }],
  };
  server.save({
    session: {
      id: "abc123",
      phase: "saved",
      step: 0,
      recipeId: "soup",
      original: recipe,
      recipe,
      changes: 0,
      marked: [],
      proposal: null,
      timers: [{ id: "t1", label: "Reis", endsAt: Date.now() + 600_000 }],
      notes: [],
      draft: null,
    },
    changed: [],
    timerIds: [],
    replace: true,
  });
}

/** A signed in device of its own, which counts what would use a microphone. */
async function device(
  browser: Browser,
  testInfo: TestInfo,
  server: ReturnType<typeof cookingServer>,
  errors: string[],
) {
  const context = await browser.newContext(testInfo.project.use);
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const opened = window as unknown as { microphones: number };
    opened.microphones = 0;
    const open = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = (constraints) => {
      opened.microphones++;
      return open(constraints);
    };
  });
  const backend = await fakeBackend(page, { server });
  return { page, backend, context };
}

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
const atStep = (page: Page, step: number) =>
  expect(page.getByText(new RegExp(`Step ${step} of`))).toBeVisible();
const timer = (page: Page) => page.getByRole("timer");
const seconds = async (page: Page) => {
  const [minutes, rest] = (await timer(page).innerText()).split(":");
  return Number(minutes) * 60 + Number(rest);
};

test("two devices cook together, and one goes on without a connection", async ({
  browser,
}, testInfo) => {
  const server = cookingServer();
  const errors: string[] = [];
  const phone = await device(browser, testInfo, server, errors);
  const tablet = await device(browser, testInfo, server, errors);

  await phone.page.goto("/kitchen/?recipe=sample&steps");
  await button(phone.page, "Start step by step").click();
  await atStep(phone.page, 1);

  // The second device takes the cooking over from the start page.
  await tablet.page.goto("/kitchen/");
  await button(tablet.page, /Continue cooking/).click();
  await atStep(tablet.page, 1);

  await button(phone.page, "Next").click();
  await atStep(tablet.page, 2);
  await button(tablet.page, "Back").click();
  await atStep(phone.page, 1);

  // On to the first step that has a timer.
  const start = button(phone.page, /^Start .+ timer/);
  for (let step = 2; !(await start.isVisible()); step++) {
    await button(phone.page, "Next").click();
    await atStep(phone.page, step);
  }
  await start.click();
  await expect(timer(tablet.page)).toBeVisible();
  const apart = (await seconds(phone.page)) - (await seconds(tablet.page));
  expect(Math.abs(apart)).toBeLessThanOrEqual(1);
  expect(server.session()!.timers).toHaveLength(1);
  await button(tablet.page, /^Stop timer/).click();
  await expect(timer(phone.page)).toHaveCount(0);
  await expect(timer(tablet.page)).toHaveCount(0);

  const step = (server.session()!.step as number) + 1;
  await phone.backend.disconnect();
  await button(phone.page, "Next").click();
  await atStep(phone.page, step + 1);
  await atStep(tablet.page, step);
  // The device keeps it until the connection is back.
  await button(phone.page, "Back").click();
  await button(phone.page, "Next").click();
  await atStep(phone.page, step + 1);
  phone.backend.reconnect();
  await atStep(tablet.page, step + 1);
  await atStep(phone.page, step + 1);

  // Neither device ever asked for a microphone.
  for (const { page } of [phone, tablet]) {
    expect(
      await page.evaluate(
        () => (window as unknown as { microphones: number }).microphones,
      ),
    ).toBe(0);
    await expect(
      page.getByRole("button", { name: /microphone off|mute/i }),
    ).toHaveCount(0);
  }
  expect(errors).toEqual([]);
  await phone.context.close();
  await tablet.context.close();
});

test("another recipe asks before it takes the place of the cooking", async ({
  browser,
}, testInfo) => {
  const server = cookingServer();
  const errors: string[] = [];
  const phone = await device(browser, testInfo, server, errors);
  const tablet = await device(browser, testInfo, server, errors);

  await phone.page.goto("/kitchen/?recipe=sample&steps");
  await button(phone.page, "Start step by step").click();
  await atStep(phone.page, 1);
  const running = server.session();

  // Opening the same recipe joins it.
  await tablet.page.goto("/kitchen/?recipe=sample&steps");
  await atStep(tablet.page, 1);
  await tablet.page.goto("/kitchen/?recipe=soup&steps");
  await expect(
    tablet.page.getByRole("heading", { name: "Still cooking." }),
  ).toBeVisible();
  expect(server.session()).toEqual(running);
  expect(errors).toEqual([]);
  await phone.context.close();
  await tablet.context.close();
});

test("a timer that runs on after saving stays on both devices", async ({
  browser,
}, testInfo) => {
  const server = cookingServer();
  const errors: string[] = [];
  const phone = await device(browser, testInfo, server, errors);
  const tablet = await device(browser, testInfo, server, errors);
  savedWithTimer(server);

  await phone.page.goto("/kitchen/");
  await tablet.page.goto("/kitchen/");
  await expect(phone.page.getByRole("timer")).toBeVisible();
  await expect(tablet.page.getByRole("timer")).toBeVisible();
  // Each reads what follows the saved cooking from its own storage now.
  await phone.page.reload();
  await tablet.page.reload();
  await button(tablet.page, "Stop timer Reis").click();
  await expect(phone.page.getByRole("timer")).toHaveCount(0);
  expect(server.session()!.timers).toEqual([]);
  expect(errors).toEqual([]);
  await phone.context.close();
  await tablet.context.close();
});

test("a backend without the live cooking still cooks", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await fakeBackend(page, { queries: false });
  await page.goto("/kitchen/?recipe=sample&steps");
  await button(page, "Start step by step").click();
  await button(page, "Next").click();
  await atStep(page, 2);
  await page.reload();
  await atStep(page, 2);
  expect(errors).toEqual([]);
});

test("the other device follows Start over", async ({ browser }, testInfo) => {
  const server = cookingServer();
  const errors: string[] = [];
  const phone = await device(browser, testInfo, server, errors);
  const tablet = await device(browser, testInfo, server, errors);

  await phone.page.goto("/kitchen/?recipe=sample&steps");
  await button(phone.page, "Start step by step").click();
  await tablet.page.goto("/kitchen/?recipe=sample&steps");
  await atStep(tablet.page, 1);
  await button(phone.page, "Next").click();
  await button(phone.page, "Next").click();
  await atStep(tablet.page, 3);

  await button(phone.page, "Back to the ingredients").click();
  await button(phone.page, "Start over").click();
  await button(phone.page, "Start step by step").click();
  await atStep(tablet.page, 1);
  await button(phone.page, "Next").click();
  await atStep(tablet.page, 2);
  expect(errors).toEqual([]);
  await phone.context.close();
  await tablet.context.close();
});

test("a timer stopped elsewhere stops on the saved screen", async ({
  browser,
}, testInfo) => {
  const server = cookingServer();
  const errors: string[] = [];
  const phone = await device(browser, testInfo, server, errors);
  const tablet = await device(browser, testInfo, server, errors);

  await phone.page.goto("/kitchen/?recipe=sample&steps");
  await button(phone.page, "Start step by step").click();
  const start = button(phone.page, /^Start .+ timer/);
  for (let step = 2; !(await start.isVisible()); step++) {
    await button(phone.page, "Next").click();
    await atStep(phone.page, step);
  }
  await start.click();
  await tablet.page.goto("/kitchen/?recipe=sample&steps");
  await expect(timer(tablet.page)).toBeVisible();

  // Saved on the other device: the fake has no route that would do it.
  const saved = { ...server.session()!, phase: "saved" };
  server.save({
    session: saved,
    changed: ["phase"],
    timerIds: [],
    replace: true,
  });
  await expect(button(phone.page, "All dishes")).toBeVisible();
  await expect(button(tablet.page, "All dishes")).toBeVisible();

  await button(tablet.page, "All dishes").click();
  await button(tablet.page, /^Stop timer/).click();
  await expect(timer(phone.page)).toHaveCount(0);
  await expect(button(phone.page, "Back to the recipe")).toBeVisible();

  // Both go on from there. Who comes second joins, and replaces nothing.
  await button(phone.page, "Back to the recipe").click();
  await button(phone.page, "Start step by step").click();
  await button(phone.page, "Next").click();
  await atStep(phone.page, 2);
  const running = server.session()!.id;
  await expect(
    tablet.page.getByRole("heading", { name: "What’s in" }),
  ).toBeVisible();
  await tablet.page.goto("/kitchen/?recipe=sample&steps");
  await atStep(tablet.page, 2);
  expect(server.session()!.id).toBe(running);
  expect(errors).toEqual([]);
  await phone.context.close();
  await tablet.context.close();
});

test("timers started apart are both there after reconnecting", async ({
  browser,
}, testInfo) => {
  const server = cookingServer();
  const errors: string[] = [];
  const phone = await device(browser, testInfo, server, errors);
  const tablet = await device(browser, testInfo, server, errors);

  await phone.page.goto("/kitchen/?recipe=sample&steps");
  await button(phone.page, "Start step by step").click();
  const start = button(phone.page, /^Start .+ timer/);
  for (let step = 2; !(await start.isVisible()); step++) {
    await button(phone.page, "Next").click();
    await atStep(phone.page, step);
  }
  await tablet.page.goto("/kitchen/?recipe=sample&steps");
  await expect(button(tablet.page, /^Start .+ timer/)).toBeVisible();

  await phone.backend.disconnect();
  await start.click();
  await button(tablet.page, /^Start .+ timer/).click();
  await expect.poll(() => server.session()!.timers.length).toBe(1);
  phone.backend.reconnect();
  await expect(timer(phone.page)).toHaveCount(2);
  await expect(timer(tablet.page)).toHaveCount(2);
  expect(errors).toEqual([]);
  await phone.context.close();
  await tablet.context.close();
});

test("a dish left on the saved screen does not replace the next cooking", async ({
  browser,
}, testInfo) => {
  const server = cookingServer();
  const errors: string[] = [];
  const phone = await device(browser, testInfo, server, errors);
  const tablet = await device(browser, testInfo, server, errors);

  await phone.page.goto("/kitchen/?recipe=sample&steps");
  await button(phone.page, "Start step by step").click();
  const start = button(phone.page, /^Start .+ timer/);
  for (let step = 2; !(await start.isVisible()); step++) {
    await button(phone.page, "Next").click();
    await atStep(phone.page, step);
  }
  await start.click();
  await tablet.page.goto("/kitchen/?recipe=sample&steps");
  await expect(timer(tablet.page)).toBeVisible();
  server.save({
    session: { ...server.session()!, phase: "saved" },
    changed: ["phase"],
    timerIds: [],
    replace: true,
  });
  await expect(button(tablet.page, "Back to the recipe")).toBeVisible();

  // It misses that the other device cooks the dish again.
  await tablet.backend.disconnect();
  await button(phone.page, "Back to the recipe").click();
  await button(phone.page, "Start step by step").click();
  await button(phone.page, "Next").click();
  await button(phone.page, "Next").click();
  await atStep(phone.page, 3);
  const running = server.session()!.id;

  await button(tablet.page, "Back to the recipe").click();
  tablet.backend.reconnect();
  // After a while without a connection, the client takes longer to try again.
  await expect(tablet.page.getByText(/Step 3 of/)).toBeVisible({
    timeout: 20_000,
  });
  expect(server.session()!.id).toBe(running);
  await atStep(phone.page, 3);
  await expect(timer(tablet.page)).toHaveCount(1);
  await expect(timer(phone.page)).toHaveCount(1);
  expect(errors).toEqual([]);
  await phone.context.close();
  await tablet.context.close();
});
