/**
 * Nobody can sign in here, so WorkOS, the Convex socket and the HTTP routes
 * are played by the tests. What the functions answer is tested in the backend.
 */
import { expect, type Page, type WebSocketRoute } from "@playwright/test";
import {
  nextCooking,
  type LiveSave,
} from "../../packages/backend/convex/liveMerge";

export const recipe = (title: string) => ({
  title,
  servings: 2,
  ingredients: [{ name: "Tomatoes", amount: "400 g" }],
  steps: [{ text: "Cook it.", uses: ["Tomatoes"] }],
});
export const dish = (title: string) => ({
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
export const kitchen = (about: string) => ({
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

type Session = {
  id: string;
  timers: { id: string; label: string; endsAt: number }[];
} & Record<string, unknown>;

/**
 * The running cooking, one for all the devices that share a server. It takes
 * what `liveCooking.save` would take.
 */
export function cookingServer() {
  let running: Session | null = null;
  const devices = new Set<() => void>();
  return {
    devices,
    current: () => running && { session: running },
    session: () => running,
    save(args: LiveSave<Session>) {
      running = nextCooking(running, args);
      devices.forEach((tell) => tell());
    },
  };
}

const cors = { "Access-Control-Allow-Origin": "*" };

/**
 * Signs in the owner, or with `guest` someone who has an account. `queries:
 * false` is a backend from before the queries, which has only the routes.
 * `published` is what the queries of the recipe site answer.
 */
export async function fakeBackend(
  page: Page,
  {
    queries = true,
    server = cookingServer(),
    guest = false,
    published = {},
  }: {
    queries?: boolean;
    server?: ReturnType<typeof cookingServer>;
    guest?: boolean;
    published?: Record<string, unknown>;
  } = {},
) {
  const values: Record<string, unknown> = { ...stored(), ...published };
  const routes: string[] = [];
  /** The subscribed queries, by their id on the socket. */
  const asked = new Map<number, string>();
  const version = { querySet: 0, identity: 0, ts: 0 };
  let socket: WebSocketRoute | undefined;
  let connected = true;

  const stamp = (ts: number) => {
    const bytes = Buffer.alloc(8);
    bytes.writeBigUInt64LE(BigInt(ts));
    return bytes.toString("base64");
  };
  const answer = (queryId: number) => {
    const name = asked.get(queryId)!;
    const found = { type: "QueryUpdated", queryId, journal: null };
    const live = name === "liveCooking:current";
    if (!name.startsWith("owner:") && !live && !(name in published)) {
      return { ...found, value: null, logLines: [] };
    }
    if (queries) {
      const value = live ? server.current() : values[name];
      return { ...found, value, logLines: [] };
    }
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

  /** The queries with this name have a new answer. */
  const renew = (name: string) => {
    const ids = [...asked].filter(([, query]) => query === name);
    if (ids.length) {
      send(
        {},
        ids.map(([id]) => answer(id)),
      );
    }
    return ids.length;
  };
  server.devices.add(() => {
    if (connected) renew("liveCooking:current");
  });

  await page.routeWebSocket(/\/api\/[\d.]+\/sync$/, (ws) => {
    // Without a connection every attempt fails.
    if (!connected) return void ws.close();
    socket = ws;
    asked.clear();
    Object.assign(version, { querySet: 0, identity: 0, ts: 0 });
    ws.onMessage((raw) => {
      const message = JSON.parse(String(raw));
      if (message.type === "Authenticate") {
        send({ identity: message.baseVersion + 1 }, []);
      }
      if (message.type === "Mutation") {
        const { requestId, udfPath } = message;
        const works = queries && udfPath === "liveCooking:save";
        if (works) server.save(message.args[0]);
        ws.send(
          JSON.stringify({
            type: "MutationResponse",
            requestId,
            success: works,
            result: works ? null : `Could not find '${udfPath}'`,
            ts: stamp(version.ts + 1),
            logLines: [],
          }),
        );
        // The client waits until it has seen this point in time.
        send({}, []);
        return;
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
      if (guest) {
        return route.fulfill({ headers: cors, json: { left: 180 } });
      }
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
      expect(renew(name), `${name} is subscribed`).not.toBe(0);
    },
    /** This device loses its connection. */
    async disconnect() {
      connected = false;
      await socket!.close();
    },
    reconnect() {
      connected = true;
    },
  };
}
