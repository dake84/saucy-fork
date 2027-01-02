import { api } from "@saucy-fork/backend/api";
import { languageExtra } from "@saucy-fork/backend/speech";
import type { Household } from "@saucy-fork/backend/planning";
import { useAccount } from "../account";
import { keepHousehold, readHere, useHere } from "../here";
import { useOwn } from "../useOwn";
import { useViewerSpeech } from "../useViewerSpeech";
import { post } from "../voice/api";

export type Kitchen = {
  settings: Household | null;
  /** What the cook is called on the recipe site. */
  name: string | null;
};

/** How the cook describes their kitchen. Null while it loads. */
export function useHousehold() {
  const { role } = useAccount();
  const owns = role === "owner";
  const viewer = useViewerSpeech();
  const here = useHere().household;
  const own = useOwn<Kitchen>(
    api.owner.household,
    owns ? {} : null,
    async (signal) =>
      (await (await post("/household", undefined, signal)).json()) as Kitchen,
  );
  const kitchen = own.data ?? null;

  /** The AI reads a new text before it is saved, which takes a moment. */
  const save = async (input: Pick<Household, "about" | "showName">) => {
    // A guest's settings stay in this browser. Without a text there is nothing
    // to read.
    if (!owns) {
      const about = input.about.trim();
      if (!about) return keepHousehold(null);
      if (about === readHere().household?.about) return;
    }
    const signal = AbortSignal.timeout(60_000);
    const response = await post(
      "/household/save",
      { ...input, ...languageExtra(viewer) },
      signal,
    );
    const settings = (await response.json()) as Household;
    if (!owns) {
      const { about, reading } = settings;
      return keepHousehold({ about, reading });
    }
    own.set({ name: kitchen?.name ?? null, settings });
  };
  const kept: Kitchen = {
    settings: here && { ...here, showName: false },
    name: null,
  };
  // The start page works without it, the settings page says so.
  const failed = own.problem !== null;
  return { kitchen: owns ? kitchen : kept, failed, retry: own.retry, save };
}
