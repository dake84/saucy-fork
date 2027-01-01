import {
  ABOUT_LENGTH,
  nothingRead,
  type Household,
  type Reading,
} from "@saucy-fork/backend/planning";
import { useRef, useState, type ReactNode } from "react";
import { useAccount } from "../account";
import { BackButton } from "../cook/BackButton";
import { NotKept } from "../here";
import { HttpError } from "../voice/api";
import { Box } from "./parts";
import { useFollowing } from "./useFollowing";
import type { useHousehold } from "./useHousehold";

// Monday first. The number is the one JavaScript uses.
const days = [
  [1, "Monday"],
  [2, "Tuesday"],
  [3, "Wednesday"],
  [4, "Thursday"],
  [5, "Friday"],
  [6, "Saturday"],
  [0, "Sunday"],
] as const;

const nothing: Household = { about: "", reading: nothingRead, showName: false };

/** The cook's kitchen in their own words. Only they and the AI see it. */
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
            saved={kitchen.settings ?? nothing}
            name={kitchen.name}
            onSave={save}
            onDone={onBack}
          />
        ) : (
          <Box title="About your kitchen" className="p-4">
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
  saved,
  name,
  onSave,
  onDone,
}: {
  saved: Household;
  name: string | null;
  onSave: ReturnType<typeof useHousehold>["save"];
  onDone: () => void;
}) {
  const owns = useAccount().role === "owner";
  // Both follow what another device saves, until the cook changes them here.
  const [about, setAbout] = useFollowing(
    saved.about,
    (typed, stored) => typed.trim() === stored,
  );
  const [showName, setShowName] = useFollowing(saved.showName);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The sous-chef declines the text. That is no failure to try again. */
  const [declined, setDeclined] = useState(false);
  const understood = useRef<HTMLDivElement>(null);
  const isNew = about.trim() !== saved.about;
  const changed = isNew || showName !== saved.showName;

  return (
    <form
      className="grid grid-cols-1 gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving) return;
        if (!changed) return onDone();
        setSaving(true);
        setProblem(null);
        setDeclined(false);
        onSave({ about, showName })
          .then(() => {
            if (!isNew) return;
            // It appears above the button, on a phone maybe out of sight.
            requestAnimationFrame(() =>
              understood.current?.scrollIntoView({ block: "center" }),
            );
          })
          .catch((cause) => {
            if (cause instanceof HttpError && cause.status === 422) {
              return setDeclined(true);
            }
            if (cause instanceof NotKept) {
              return setProblem(`Not saved. ${cause.message}`);
            }
            setProblem(
              cause instanceof HttpError && cause.status === 429
                ? `Not saved. ${cause.message}`
                : "Not saved. Your text is still here, so try again.",
            );
          })
          .finally(() => setSaving(false));
      }}
    >
      <Box title="About your kitchen" className="grid gap-3 p-4">
        <label htmlFor="about" className="text-xl leading-snug font-bold">
          Who eats with you? What do you like, what is off the table, and when
          do you cook?
        </label>
        <textarea
          id="about"
          className="field block w-full resize-none py-3 leading-snug"
          rows={7}
          maxLength={ABOUT_LENGTH}
          placeholder="Write it in your own words, in any language."
          value={about}
          readOnly={saving}
          onChange={(event) => setAbout(event.target.value)}
        />
        <p className="text-lg leading-snug text-soft">
          {owns
            ? "The AI gets this text with every suggestion. It is never published."
            : "Saved in this browser only. The AI gets this text with every suggestion. Clear it and save to delete it."}
        </p>
      </Box>

      <div ref={understood} role="status">
        {saved.about && !isNew && <Understood reading={saved.reading} />}
      </div>

      {owns && (
        <Box title="On the recipe site" className="p-4">
          <label className="flex min-h-12 cursor-pointer items-center gap-3 font-bold">
            <input
              type="checkbox"
              className="size-6 shrink-0"
              checked={showName}
              disabled={saving}
              onChange={(event) => setShowName(event.target.checked)}
            />
            Show my name on all my dishes
          </label>
          <p className="mt-1 text-lg text-soft wrap-anywhere">
            {name
              ? `Shown as ${name}. You can change the name on the recipe site.`
              : "You have no name yet. You get one when you sign in on the recipe site."}
          </p>
        </Box>
      )}

      <div className="grid gap-3 pr-1">
        {declined && (
          <p role="status" className="text-xl font-bold">
            Not saved. The sous-chef cannot help with this text, so please
            change it.
          </p>
        )}
        {problem && (
          <p role="alert" className="text-xl font-bold text-chilli">
            {problem}
          </p>
        )}
        <button
          className="printed-button min-h-18 bg-ink text-2xl text-white"
          aria-disabled={saving}
        >
          {!saving ? (changed ? "Save" : "Done") : isNew ? "Reading" : "Saving"}
        </button>
      </div>
    </form>
  );
}

/** What the app does with the text by itself, so that a mistake shows. */
function Understood({
  reading: { portions, cookingDays, vegetarian, points },
}: {
  reading: Reading;
}) {
  const cooking = days.filter(([day]) => cookingDays.includes(day));
  const facts = [
    portions && `Starts with ${portions} portion${portions === 1 ? "" : "s"}`,
    vegetarian && "Starts vegetarian",
    cooking.length > 0 &&
      `Meal prep lasts until you cook again: ${cooking.map(([, name]) => name).join(", ")}`,
    ...points,
  ].filter((fact) => typeof fact === "string");
  return (
    <Box title="What the AI understood">
      {facts.length > 0 && (
        <ul className="divide-y-2 divide-ink border-b-2 border-ink">
          {facts.map((fact) => (
            <li
              key={fact}
              className="px-4 py-2.5 leading-snug font-bold wrap-anywhere"
            >
              {fact}
            </li>
          ))}
        </ul>
      )}
      <p className="px-4 py-3 text-lg leading-snug text-soft">
        {facts.length > 0
          ? "Something wrong or missing? Change your text."
          : "Nothing it can use for a dish yet. Tell it a little more."}
      </p>
    </Box>
  );
}
