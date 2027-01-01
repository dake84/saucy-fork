import type { Household } from "@saucy-fork/backend/planning";
import { useCallback, useEffect, useState } from "react";
import { useAccount } from "../account";
import { keepHousehold, readHere, useHere } from "../here";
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
  const here = useHere().household;
  const [kitchen, setKitchen] = useState<Kitchen | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const signal = AbortSignal.timeout(20_000);
      const response = await post("/household", undefined, signal);
      setKitchen((await response.json()) as Kitchen);
    } catch {
      // The start page works without it, the settings page says so.
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    if (!owns) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the answer
    void load();
  }, [load, owns]);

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
    const response = await post("/household/save", input, signal);
    const settings = (await response.json()) as Household;
    if (!owns) {
      const { about, reading } = settings;
      return keepHousehold({ about, reading });
    }
    setKitchen((last) => ({ name: last?.name ?? null, settings }));
  };
  const retry = () => {
    setFailed(false);
    void load();
  };
  const kept: Kitchen = {
    settings: here && { ...here, showName: false },
    name: null,
  };
  return { kitchen: owns ? kitchen : kept, failed, retry, save };
}
