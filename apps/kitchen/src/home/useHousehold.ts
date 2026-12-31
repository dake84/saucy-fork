import type { Household } from "@saucy-fork/backend/planning";
import { useCallback, useEffect, useState } from "react";
import { post } from "../voice/api";

export type Kitchen = {
  settings: Household | null;
  /** What the cook is called on the recipe site. */
  name: string | null;
};

/** Who eats and when there is cooking. Null while it loads. */
export function useHousehold() {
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
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the answer
    void load();
  }, [load]);

  const save = async (settings: Household) => {
    await post("/household/save", settings, AbortSignal.timeout(20_000));
    setKitchen((last) => ({ name: last?.name ?? null, settings }));
  };
  const retry = () => {
    setFailed(false);
    void load();
  };
  return { kitchen, failed, retry, save };
}
