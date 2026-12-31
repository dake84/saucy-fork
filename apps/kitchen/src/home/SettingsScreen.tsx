import {
  MAX_EATERS,
  TASTE_LENGTH,
  type Household,
} from "@saucy-fork/backend/planning";
import { useState, type ReactNode } from "react";
import { BackButton } from "../cook/BackButton";
import { Box, Stepper } from "./parts";
import type { useHousehold } from "./useHousehold";

const eaters = [
  ["flexible", "Eat everything"],
  ["vegetarian", "Vegetarian"],
  ["vegan", "Vegan"],
] as const;

// Monday first. The number is the one JavaScript uses.
const days = [
  [1, "Mo", "Monday"],
  [2, "Tu", "Tuesday"],
  [3, "We", "Wednesday"],
  [4, "Th", "Thursday"],
  [5, "Fr", "Friday"],
  [6, "Sa", "Saturday"],
  [0, "Su", "Sunday"],
] as const;

const nobody: Household = {
  eaters: { flexible: 0, vegetarian: 0, vegan: 0 },
  cookingDays: [],
  taste: "",
  showName: false,
};

/** Who eats here. Only the cook sees it, and the AI that suggests dishes. */
export function SettingsScreen({
  household: { kitchen, failed, retry, save },
  timers,
  onBack,
}: {
  household: ReturnType<typeof useHousehold>;
  timers: ReactNode;
  onBack: () => void;
}) {
  return (
    <main className="min-h-dvh pb-[max(2rem,env(safe-area-inset-bottom))]">
      <header className="on-chilli bg-chilli pt-[max(0.75rem,env(safe-area-inset-top))] pb-16 text-white">
        <div className="mx-auto max-w-3xl px-4">
          <BackButton onClick={onBack}>All dishes</BackButton>
          <h1 className="mt-2 text-5xl leading-[1.02] font-extrabold sm:text-7xl short:text-5xl">
            Your kitchen
          </h1>
        </div>
      </header>
      <div className="mx-auto -mt-10 grid w-full max-w-3xl grid-cols-1 gap-6 px-4">
        {timers}
        {kitchen ? (
          <Settings
            initial={kitchen.settings ?? nobody}
            name={kitchen.name}
            onSave={save}
            onDone={onBack}
          />
        ) : (
          <Box title="Who eats" className="p-4">
            {failed ? (
              <>
                <p>Your settings could not be loaded.</p>
                <button
                  className="min-h-12 font-bold underline decoration-2 underline-offset-3"
                  onClick={retry}
                >
                  Try again
                </button>
              </>
            ) : (
              <p role="status" className="text-soft">
                Loading your settings…
              </p>
            )}
          </Box>
        )}
      </div>
    </main>
  );
}

function Settings({
  initial,
  name,
  onSave,
  onDone,
}: {
  initial: Household;
  name: string | null;
  onSave: (household: Household) => Promise<void>;
  onDone: () => void;
}) {
  const [household, setHousehold] = useState(initial);
  const [saving, setSaving] = useState<"no" | "yes" | "failed">("no");
  const { cookingDays } = household;
  const change = (part: Partial<Household>) =>
    setHousehold({ ...household, ...part });

  return (
    <form
      className="grid grid-cols-1 gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving === "yes") return;
        setSaving("yes");
        onSave(household).then(onDone, () => setSaving("failed"));
      }}
    >
      <Box title="Who eats">
        <ul className="divide-y-2 divide-ink">
          {eaters.map(([diet, label]) => (
            <li
              key={diet}
              className="flex items-center justify-between gap-3 px-4 py-2.5 font-bold"
            >
              {label}
              <Stepper
                label={label}
                value={household.eaters[diet]}
                min={0}
                max={MAX_EATERS}
                onChange={(count) =>
                  change({ eaters: { ...household.eaters, [diet]: count } })
                }
              />
            </li>
          ))}
        </ul>
      </Box>

      <Box title="Cooking days" className="grid gap-3 p-4">
        <fieldset className="grid grid-cols-7 gap-1.5">
          <legend className="sr-only">Cooking days</legend>
          {days.map(([day, short, long]) => (
            <label
              key={day}
              className="grid min-h-13 cursor-pointer place-items-center rounded-xl border-3 border-ink font-bold has-checked:bg-ink has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
            >
              <input
                type="checkbox"
                className="sr-only"
                aria-label={long}
                checked={cookingDays.includes(day)}
                onChange={(event) =>
                  change({
                    cookingDays: event.target.checked
                      ? [...cookingDays, day]
                      : cookingDays.filter((other) => other !== day),
                  })
                }
              />
              <span aria-hidden="true">{short}</span>
            </label>
          ))}
        </fieldset>
        <p className="text-lg text-soft">
          Meal prep then covers the days until you cook again.
        </p>
      </Box>

      <Box title="Likes and dislikes" className="p-3">
        <textarea
          className="field block w-full resize-none py-3 leading-snug"
          rows={3}
          maxLength={TASTE_LENGTH}
          aria-label="Likes and dislikes"
          placeholder="Spicy and sour. No coriander."
          value={household.taste}
          onChange={(event) => change({ taste: event.target.value })}
        />
      </Box>

      <Box title="On the recipe site" className="p-4">
        <label className="flex min-h-12 cursor-pointer items-center gap-3 font-bold">
          <input
            type="checkbox"
            className="size-6 shrink-0"
            checked={household.showName}
            onChange={(event) => change({ showName: event.target.checked })}
          />
          Show my name on all my dishes
        </label>
        <p className="mt-1 text-lg text-soft wrap-anywhere">
          {name
            ? `Shown as ${name}. You can change the name on the recipe site.`
            : "You have no name yet. You get one when you sign in on the recipe site."}
        </p>
      </Box>

      <div className="grid gap-3 pr-1">
        {saving === "failed" && (
          <p role="alert" className="text-xl font-bold text-chilli">
            Not saved. Check the connection and try again.
          </p>
        )}
        <button
          className="printed-button min-h-18 bg-ink text-2xl text-white"
          disabled={saving === "yes"}
        >
          {saving === "yes" ? "Saving" : "Save"}
        </button>
        <p className="text-lg leading-snug text-soft">
          Who eats, the days and your taste are never published. The AI gets
          them to suggest dishes that fit.
        </p>
      </div>
    </form>
  );
}
