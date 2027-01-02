// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { sampleRecipe } from "./sampleRecipe";
import schema from "./schema";

const modules = import.meta.glob("./**/*.*s");
const HOUR = 60 * 60_000;

const recipe = {
  title: "Suppe",
  servings: 2,
  ingredients: [{ name: "Salz", amount: "1 TL" }],
  steps: [
    { text: "Schneiden.", uses: [] },
    { text: "Kochen.", uses: ["Salz"] },
  ],
};
const session = {
  id: "cooking-1",
  phase: "cooking" as const,
  step: 0,
  recipeId: null,
  original: recipe,
  recipe,
  changes: 0,
  marked: [],
  proposal: null,
  timers: [],
  notes: [],
  draft: null,
};

const setup = () => {
  const t = convexTest(schema, modules);
  const as = (subject: string) =>
    t
      .withRequestMetadata({ ip: "203.0.113.7" })
      .withIdentity({ subject, issuer: "https://api.workos.com/" });
  const stored = () => t.run((ctx) => ctx.db.query("liveCookings").collect());
  return { t, as, owner: as("user_owner"), stored };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OWNER_WORKOS_USER_ID", "user_owner");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("the running cooking", () => {
  it("is there for the owner's other device", async () => {
    const { t, owner } = setup();
    const timers = [{ id: "t1", label: "Reis", endsAt: Date.now() + HOUR }];
    await owner.mutation(api.liveCooking.save, {
      session: { ...session, timers },
      changed: [],
      timerIds: [],
      replace: true,
    });
    expect(await owner.query(api.liveCooking.current)).toEqual({
      session: { ...session, timers },
    });
    const addresses = await t.run((ctx) =>
      ctx.db.query("writeAddresses").collect(),
    );
    expect(addresses).toMatchObject([
      { userId: "user_owner", kind: "cooking" },
    ]);
  });

  it("takes the sample recipe as the app starts it", async () => {
    const { owner, stored } = setup();
    await owner.mutation(api.liveCooking.save, {
      session: { ...session, original: sampleRecipe, recipe: sampleRecipe },
      changed: [],
      timerIds: [],
      replace: true,
    });
    expect(await stored()).toHaveLength(1);
  });

  it("takes only what a device changed", async () => {
    const { owner, stored } = setup();
    const save = (changed: ("step" | "notes")[], patch: object) =>
      owner.mutation(api.liveCooking.save, {
        session: { ...session, ...patch },
        changed,
        timerIds: [],
        replace: true,
      });
    await save([], {});
    await save(["step"], { step: 1 });
    // The other device has not seen the step yet.
    await save(["notes"], { notes: ["Mehr Salz"] });
    expect((await stored())[0].session).toMatchObject({
      step: 1,
      notes: ["Mehr Salz"],
    });
    await save(["step"], { step: 0 });
    expect((await stored())[0].session.step).toBe(0);
  });

  it("is one per owner: another one takes its place", async () => {
    const { owner, stored } = setup();
    await owner.mutation(api.liveCooking.save, {
      session: { ...session, notes: ["Alt"] },
      changed: [],
      timerIds: [],
      replace: true,
    });
    await owner.mutation(api.liveCooking.save, {
      session: { ...session, id: "cooking-2" },
      changed: ["step"],
      timerIds: [],
      replace: true,
    });
    expect((await stored()).map(({ session }) => session)).toEqual([
      { ...session, id: "cooking-2" },
    ]);
  });

  const rice = { id: "rice", label: "Reis", endsAt: 1000 };
  const egg = { id: "egg", label: "Ei", endsAt: 2000 };
  const save = (
    owner: ReturnType<typeof setup>["owner"],
    timers: (typeof rice)[],
    timerIds: string[],
    patch: { id?: string; replace?: boolean } = {},
  ) =>
    owner.mutation(api.liveCooking.save, {
      session: { ...session, id: patch.id ?? session.id, timers },
      changed: [],
      timerIds,
      replace: patch.replace ?? false,
    });

  it("merges the timers of two devices by id", async () => {
    vi.setSystemTime(0);
    const { owner, stored } = setup();
    await save(owner, [], [], { replace: true });
    await save(owner, [egg], ["egg"]);
    // The other device was offline and has not seen that one.
    await save(owner, [rice], ["rice"]);
    expect((await stored())[0].session.timers).toEqual([rice, egg]);
    await save(owner, [rice], ["egg"]);
    expect((await stored())[0].session.timers).toEqual([rice]);
  });

  it("keeps the timers when another cooking takes the place", async () => {
    vi.setSystemTime(0);
    const { owner, stored } = setup();
    await save(owner, [rice], ["rice"], { replace: true });
    await save(owner, [], [], { id: "cooking-2", replace: true });
    expect((await stored())[0].session).toMatchObject({
      id: "cooking-2",
      timers: [rice],
    });
    // Without taking its place, only the timers count.
    await save(owner, [], ["rice"], { id: "cooking-3" });
    expect((await stored())[0].session).toMatchObject({
      id: "cooking-2",
      timers: [],
    });
  });

  it("keeps a cooking that began since the device last looked", async () => {
    const { owner, stored } = setup();
    const replace = (id: string, over: string) =>
      owner.mutation(api.liveCooking.save, {
        session: { ...session, id },
        changed: [],
        timerIds: [],
        replace: true,
        over,
      });
    await replace("saved", "saved");
    await replace("phone", "saved");
    await replace("tablet", "saved");
    expect((await stored())[0].session.id).toBe("phone");
  });

  it("is closed to visitors and other accounts", async () => {
    const { t, as, owner, stored } = setup();
    await owner.mutation(api.liveCooking.save, {
      session,
      changed: [],
      timerIds: [],
      replace: true,
    });
    for (const client of [t, as("user_guest")]) {
      expect(await client.query(api.liveCooking.current)).toBeNull();
      await expect(
        client.mutation(api.liveCooking.save, {
          session: { ...session, step: 1 },
          changed: ["step"],
          timerIds: [],
          replace: true,
        }),
      ).rejects.toThrow("Only for the owner");
    }
    expect((await stored())[0].session.step).toBe(0);
  });

  it("is closed to all while no owner is set", async () => {
    vi.stubEnv("OWNER_WORKOS_USER_ID", "");
    const { owner } = setup();
    await expect(
      owner.mutation(api.liveCooking.save, {
        session,
        changed: [],
        timerIds: [],
        replace: true,
      }),
    ).rejects.toThrow("Only for the owner");
  });

  const long = "x".repeat(1500);
  const timer = { id: "t", label: "Reis", endsAt: 0 };
  it.each<[string, object]>([
    ["a long id", { id: "x".repeat(65) }],
    ["a step the recipe has not", { step: 2 }],
    ["too many notes", { notes: Array<string>(21).fill("a") }],
    ["a long note", { notes: ["x".repeat(501)] }],
    ["too many timers", { timers: Array(21).fill(timer) }],
    ["a long label", { timers: [{ ...timer, label: "x".repeat(41) }] }],
    ["a timer in a week", { timers: [{ ...timer, endsAt: 7 * 24 * HOUR }] }],
    ["a long recipe title", { recipe: { ...recipe, title: "x".repeat(201) } }],
    [
      "too much in all",
      {
        draft: {
          ...recipe,
          steps: Array(40).fill({ text: long, uses: [] }),
        },
        recipe: { ...recipe, steps: Array(40).fill({ text: long, uses: [] }) },
        original: {
          ...recipe,
          steps: Array(40).fill({ text: long, uses: [] }),
        },
        notes: Array(20).fill("x".repeat(500)),
        proposal: {
          summary: "x",
          ingredients: [],
          steps: Array(40).fill({ index: 0, text: long }),
        },
      },
    ],
  ])("refuses %s", async (_, patch) => {
    vi.setSystemTime(0);
    const { owner, stored } = setup();
    await expect(
      owner.mutation(api.liveCooking.save, {
        session: { ...session, ...patch },
        changed: [],
        timerIds: [],
        replace: true,
      }),
    ).rejects.toThrow("cannot be stored");
    expect(await stored()).toEqual([]);
  });

  it("is deleted a day after its last change", async () => {
    const { t, owner, stored } = setup();
    const pass = async (ms: number) => {
      vi.advanceTimersByTime(ms);
      await t.finishInProgressScheduledFunctions();
    };
    await owner.mutation(api.liveCooking.save, {
      session,
      changed: [],
      timerIds: [],
      replace: true,
    });
    await pass(20 * HOUR);
    await owner.mutation(api.liveCooking.save, {
      session: { ...session, step: 1 },
      changed: ["step"],
      timerIds: [],
      replace: true,
    });
    await pass(23 * HOUR);
    expect(await stored()).toHaveLength(1);
    await pass(2 * HOUR);
    expect(await stored()).toEqual([]);
    expect(await owner.query(api.liveCooking.current)).toBeNull();
  });
});
