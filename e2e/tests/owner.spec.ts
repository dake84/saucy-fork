/**
 * The owner's kitchen follows what another device saves. Nobody can sign in
 * here, so WorkOS, the Convex socket and the HTTP routes are played by the
 * test. What the queries answer is tested in the backend.
 */
import {
  expect,
  test as base,
  type Page,
  type WebSocketRoute,
} from "@playwright/test";

const recipe = (title: string) => ({
  title,
  servings: 2,
  ingredients: [{ name: "Tomatoes", amount: "400 g" }],
  steps: [{ text: "Cook it.", uses: ["Tomatoes"] }],
});
const dish = (title: string) => ({
  recipeId: "soup",
  title,
  servings: 2,
  minutes: 20,
  ingredients: ["Tomatoes"],
  cookedAt: null,
  notes: [],
  timesCooked: 0,
  rating: null,
});
const kitchen = (about: string) => ({
  settings: {
    about,
    reading: {
      portions: null,
      cookingDays: [],
      vegetarian: false,
      points: [],
    },
    showName: false,
  },
  name: "Cook",
});

/** What the backend holds, as the queries answer it. */
const stored = () =>
  ({
    "owner:dishes": { dishes: [dish("Tomato soup")] },
    "owner:recipe": { recipe: recipe("Tomato soup") },
    "owner:details": { details: null },
    "owner:household": kitchen("Two of us"),
  }) as Record<string, unknown>;

const jwt = () => {
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const iat = Math.floor(Date.now() / 1000);
  const claims = { sub: "user_owner", sid: "session", iat, exp: iat + 3600 };
  return `${part({ alg: "RS256" })}.${part(claims)}.signature`;
};

const cors = { "Access-Control-Allow-Origin": "*" };

/**
 * Signs in the owner. `queries: false` is a backend from before the queries,
 * which has only the routes.
 */
async function fakeBackend(page: Page, { queries = true } = {}) {
  const values = stored();
  const routes: string[] = [];
  /** The subscribed queries, by their id on the socket. */
  const asked = new Map<number, string>();
  const version = { querySet: 0, identity: 0, ts: 0 };
  let socket: WebSocketRoute | undefined;

  const stamp = (ts: number) => {
    const bytes = Buffer.alloc(8);
    bytes.writeBigUInt64LE(BigInt(ts));
    return bytes.toString("base64");
  };
  const answer = (queryId: number) => {
    const name = asked.get(queryId)!;
    const found = { type: "QueryUpdated", queryId, journal: null };
    if (!name.startsWith("owner:")) {
      return { ...found, value: null, logLines: [] };
    }
    if (queries) return { ...found, value: values[name], logLines: [] };
    return {
      type: "QueryFailed",
      queryId,
      errorMessage: `Could not find public function for '${name}'`,
      errorData: null,
      logLines: [],
      journal: null,
    };
  };
  const send = (change: Partial<typeof version>, modifications: object[]) => {
    const before = { ...version, ts: stamp(version.ts) };
    Object.assign(version, change, { ts: version.ts + 1 });
    socket!.send(
      JSON.stringify({
        type: "Transition",
        startVersion: before,
        endVersion: { ...version, ts: stamp(version.ts) },
        modifications,
      }),
    );
  };

  await page.routeWebSocket(/\/api\/[\d.]+\/sync$/, (ws) => {
    socket = ws;
    asked.clear();
    Object.assign(version, { querySet: 0, identity: 0, ts: 0 });
    ws.onMessage((raw) => {
      const message = JSON.parse(String(raw));
      if (message.type === "Authenticate") {
        send({ identity: message.baseVersion + 1 }, []);
      }
      if (message.type !== "ModifyQuerySet") return;
      const answers = [];
      for (const change of message.modifications) {
        if (change.type === "Remove") asked.delete(change.queryId);
        else {
          asked.set(change.queryId, change.udfPath);
          answers.push(answer(change.queryId));
        }
      }
      send({ querySet: message.newVersion }, answers);
    });
  });

  await page.route("https://api.workos.com/**", (route) =>
    route.fulfill({
      headers: cors,
      json: {
        user: { object: "user", id: "user_owner", email: "cook@example.com" },
        access_token: jwt(),
        refresh_token: "refresh",
      },
    }),
  );
  const answers: Record<string, () => unknown> = {
    dishes: () => (values["owner:dishes"] as { dishes: unknown }).dishes,
    recipe: () => (values["owner:recipe"] as { recipe: unknown }).recipe,
    details: () => null,
    household: () => values["owner:household"],
  };
  await page.route(/\/api\/[a-z-]+$/, (route) => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1)!;
    if (name === "access") {
      return route.fulfill({ status: 204, headers: cors });
    }
    routes.push(name);
    return route.fulfill({ headers: cors, json: answers[name]?.() ?? null });
  });
  await page.addInitScript(() =>
    localStorage.setItem("workos:refresh-token", "refresh"),
  );

  return {
    /** The HTTP routes that were asked for something to show. */
    routes,
    /** Another device saves something. */
    save(name: string, value: unknown) {
      values[name] = value;
      const ids = [...asked].filter(([, query]) => query === name);
      expect(ids, `${name} is subscribed`).not.toHaveLength(0);
      send(
        {},
        ids.map(([id]) => answer(id)),
      );
    },
  };
}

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
