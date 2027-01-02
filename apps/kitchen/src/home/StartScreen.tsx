import {
  cleanItems,
  MAX_PORTIONS,
  TEXT_LENGTH,
  type Direction,
  type Dish,
  type Household,
} from "@saucy-fork/backend/planning";
import { sampleFor } from "@saucy-fork/backend/sampleRecipe";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SignInFor } from "../AccountGate";
import { useAccount, type Role } from "../account";
import { keepNotes, noteKey, useHere } from "../here";
import { siteUrl } from "../site";
import { useViewerSpeech } from "../useViewerSpeech";
import { useVoiceLeft } from "../voice/allowance";
import { MicrophoneButton, ProblemNote } from "../cook/Dock";
import { Camera } from "../cook/icons";
import type { Session } from "../cook/session";
import { ItemList } from "./ItemList";
import { Path } from "./Path";
import { Box, DishRow, Row, Rows, Stepper, Switch, Waiting } from "./parts";
import {
  dietOf,
  labelOf,
  latestOf,
  portionsOf,
  type Draft,
  type Spot,
  type usePlan,
} from "./plan";
import { othersOf, pathOf, valueOf } from "./tree";
import type { Photo } from "./usePhotos";
import type { Planner } from "./usePlanner";

const FIRST_DISHES = 8;

const waiting = {
  photo: "Reading the photo",
  directions: "Looking for ideas",
  suggest: "Writing a recipe",
  refine: "Changing the recipe",
  save: "Saving",
};

export function StartScreen({
  planner,
  store,
  household,
  dishes,
  photos,
  sampleListed,
  dishesFailed,
  onReloadDishes,
  underway,
  timers,
  onContinue,
  onOpenDish,
  onOpenDraft,
  onOpenSample,
  onOpenSettings,
  onNewRecipe,
  onSignIn,
}: {
  planner: Planner;
  store: ReturnType<typeof usePlan>;
  household: Household | null;
  /** Null while they load. */
  dishes: Dish[] | null;
  photos: Record<string, Photo>;
  /** The sample recipe is one of the published `dishes`. */
  sampleListed: boolean;
  dishesFailed: "login" | "connection" | null;
  onReloadDishes: () => void;
  /** The cooking that was not finished. */
  underway: Session | null;
  timers: ReactNode;
  onContinue: () => void;
  onOpenDish: (recipeId: string) => void;
  onOpenDraft: (id: string) => void;
  onOpenSample: () => void;
  onOpenSettings: () => void;
  onNewRecipe: () => void;
  onSignIn: () => void;
}) {
  const { role, signOut } = useAccount();
  const ai = role !== "visitor";
  const owns = role === "owner";
  const here = useHere();
  // The sample recipe has no page of its own, so its note stands here.
  const sampleNotes = here.notes[noteKey(null)];
  const sample = sampleFor(useViewerSpeech());
  const listening = planner.conversation.microphone === "listening";
  const voiceLeft = useVoiceLeft(listening);
  const { spots, spot, clear } = store;
  const unsaved = ai
    ? store.written.filter((draft) => !valueOf(draft.versions).recipeId)
    : [];
  const { items, buy, found, stale, drafts } = spot;
  const portions = portionsOf(spot, household);
  const { text, setText, task, conversation } = planner;
  const [all, setAll] = useState(false);
  const [allNew, setAllNew] = useState(false);
  const results = useRef<HTMLDivElement>(null);

  const own = (found?.matches ?? []).flatMap((match) => {
    const dish = dishes?.find(({ recipeId }) => recipeId === match.recipeId);
    return dish ? { dish, match } : [];
  });
  const cooked = (dishes ?? []).filter(({ cookedAt }) => cookedAt !== null);
  const uncooked = (dishes ?? []).filter(({ cookedAt }) => cookedAt === null);
  const shown = all ? cooked : cooked.slice(0, FIRST_DISHES);

  // What was just found is further down than the field it came from.
  const arrived = task
    ? ""
    : `${spots.at} ${items.length} ${found !== null} ${drafts.length}`;
  const seen = useRef(arrived);
  useEffect(() => {
    if (!arrived || arrived === seen.current) return;
    seen.current = arrived;
    results.current?.scrollIntoView({
      block: "nearest",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }, [arrived]);

  // What was heard stays in the field until it is worked in.
  const understood = conversation.heard || (text ? "" : (task?.you ?? ""));

  const submit = () => {
    if (text.trim()) planner.submit();
  };

  return (
    <main className="min-h-dvh pb-[max(2rem,env(safe-area-inset-bottom))]">
      <header className="on-chilli bg-chilli pt-[max(1rem,env(safe-area-inset-top))] pb-16 text-white">
        <div className="mx-auto grid max-w-3xl grid-cols-1 gap-4 px-4">
          {(underway || timers) && (
            <div className="grid grid-cols-1 gap-3 pb-2 text-ink">
              {underway && (
                <button
                  className="printed-button mr-1 grid min-h-18 gap-0.5 bg-ink px-4 py-3 text-left text-white [--edge:#fff]"
                  onClick={onContinue}
                >
                  <span className="text-2xl leading-tight">
                    Continue cooking
                  </span>
                  <span className="text-lg leading-snug font-medium wrap-anywhere">
                    {underway.recipe.title},{" "}
                    {underway.phase === "closing"
                      ? "notes for next time"
                      : `step ${underway.step + 1} of ${underway.recipe.steps.length}`}
                  </span>
                </button>
              )}
              {timers}
            </div>
          )}
          <div className="-mt-2 -mb-3 flex items-center justify-between gap-4 text-lg font-bold">
            <a
              href={siteUrl}
              className="flex min-h-12 items-center underline decoration-2 underline-offset-4"
            >
              Recipe site
            </a>
            {ai && (
              <button
                className="min-h-12 underline decoration-2 underline-offset-4"
                onClick={onOpenSettings}
              >
                Your kitchen
              </button>
            )}
            {role === "guest" && (
              <button
                className="min-h-12 underline decoration-2 underline-offset-4"
                onClick={signOut}
              >
                Sign out
              </button>
            )}
          </div>
          {ai && (
            <button
              className="printed-button min-h-12 justify-self-start bg-white px-3 text-lg text-ink [--edge:var(--color-ink)]"
              onClick={onNewRecipe}
            >
              Import a recipe
            </button>
          )}
          <h1 className="text-5xl leading-[1.02] font-extrabold text-balance sm:text-7xl short:text-5xl">
            What’s in the kitchen?
          </h1>
          {ai && (
            <div className="flex flex-wrap gap-3">
              <Switch
                label="Meat or vegetarian"
                value={dietOf(spot, household)}
                options={[
                  ["meat", "Meat"],
                  ["vegetarian", "Vegetarian"],
                ]}
                onChange={(diet) =>
                  planner.choose(
                    { diet: diet === "meat" ? "Meat" : "Vegetarian" },
                    { diet },
                  )
                }
              />
              <Switch
                label="One meal or meal prep"
                value={spot.meals}
                options={[
                  ["one", "1 meal"],
                  ["prep", "Meal prep"],
                ]}
                onChange={(meals) =>
                  planner.choose(
                    { meals: meals === "prep" ? "Meal prep" : "1 meal" },
                    { meals },
                  )
                }
              />
              <Stepper
                label="Portions"
                unit={
                  spot.meals === "prep"
                    ? "per meal"
                    : portions === 1
                      ? "portion"
                      : "portions"
                }
                value={portions}
                min={1}
                max={MAX_PORTIONS}
                onChange={(count) =>
                  planner.choose(
                    { portions: `${count} portions` },
                    { portions: count },
                  )
                }
              />
              <button
                className={`min-h-12 rounded-xl border-3 border-ink px-3 text-lg font-bold ${spot.useUp ? "bg-ink text-white" : "bg-white text-ink"}`}
                aria-pressed={spot.useUp}
                onClick={() =>
                  planner.choose(
                    {
                      useUp: spot.useUp ? "No need to use it up" : "Use it up",
                    },
                    { useUp: !spot.useUp },
                  )
                }
              >
                Use it up
              </button>
            </div>
          )}
        </div>
      </header>

      <div className="mx-auto -mt-9 grid max-w-3xl grid-cols-1 gap-6 px-4">
        {!ai && (
          <div className="rounded-xl border-3 border-ink bg-white px-4 py-3">
            <SignInFor what="find a dish from a photo, your words or your voice" />
          </div>
        )}
        {ai && (
          <form
            className="grid grid-cols-1 gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <textarea
              className="field block w-full resize-none py-3 leading-snug"
              rows={2}
              value={understood || text}
              readOnly={understood !== ""}
              maxLength={TEXT_LENGTH}
              aria-label="What you have, and what you are in the mood for"
              placeholder="Half a cabbage, tofu, noodles. Something spicy."
              enterKeyHint="search"
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.shiftKey) return;
                if (event.nativeEvent.isComposing) return;
                event.preventDefault();
                submit();
              }}
            />
            <div className="grid grid-cols-[1fr_1.15fr_1fr] gap-3 pr-1 pb-1">
              <label className="printed-button flex min-h-18 min-w-0 cursor-pointer flex-col items-center justify-center bg-white text-[min(1.25rem,5.2vw)] leading-tight has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink">
                <input
                  type="file"
                  accept="image/*"
                  // A phone opens its camera: Android's picker for images has
                  // none. A computer ignores this and offers its files.
                  capture="environment"
                  multiple
                  className="sr-only"
                  onChange={(event) => {
                    const files = [...(event.target.files ?? [])];
                    // The same photo can be chosen once more.
                    event.target.value = "";
                    if (files.length > 0) planner.look(files);
                  }}
                />
                <Camera className="size-8" />
                Photo
              </label>
              <MicrophoneButton
                invite
                conversation={{
                  ...conversation,
                  // The line below says what is going on.
                  thinking: task !== null && conversation.microphone !== "off",
                }}
              />
              <button
                className="printed-button min-h-18 bg-ink text-[min(1.5rem,6.2vw)] text-white disabled:bg-white"
                disabled={!text.trim()}
              >
                Go
              </button>
            </div>
            {role === "guest" && voiceLeft && (
              <p className="text-lg leading-snug text-soft">{voiceLeft}</p>
            )}
            {task ? (
              <Waiting
                onCancel={() => {
                  if (!text) setText(task.you);
                  planner.cancel();
                }}
              >
                {waiting[task.name]}
              </Waiting>
            ) : (
              planner.problem && (
                <ProblemNote
                  conversation={planner}
                  onRetry={planner.retry}
                  onSignIn={onSignIn}
                />
              )
            )}
          </form>
        )}

        {ai && (
          <div
            ref={results}
            className="grid scroll-my-4 grid-cols-1 gap-6 empty:hidden"
          >
            <Path
              steps={pathOf(spots).map(({ id, value }) => ({
                id,
                label: labelOf(value),
              }))}
              others={othersOf(spots).map(({ id, value }) => ({
                id,
                label: labelOf(value),
              }))}
              onGo={planner.showSpot}
            />
            {own.length > 0 && (
              <Box title={owns ? "Yours that fit" : "Recipes that fit"}>
                <Rows>
                  {own.map(({ dish, match }) => (
                    <DishRow
                      key={dish.recipeId}
                      dish={dish}
                      match={match}
                      photo={photos[dish.recipeId]}
                      onClick={() => onOpenDish(dish.recipeId)}
                    />
                  ))}
                </Rows>
              </Box>
            )}
            {found &&
              own.length === 0 &&
              (owns ? cooked : (dishes ?? [])).length > 0 && (
                <p className="text-xl leading-snug font-bold">
                  {owns
                    ? "None of your own dishes fits."
                    : "No recipe here fits."}
                </p>
              )}

            {found && found.directions.length > 0 && (
              <Box title={spot.meals === "prep" ? "New, to cook ahead" : "New"}>
                <Rows>
                  {found.directions.map((direction) => (
                    <DirectionRow
                      key={direction.title}
                      direction={direction}
                      drafts={drafts.filter(
                        (draft) => draft.direction === direction.title,
                      )}
                      onWrite={() => planner.write(direction, false)}
                      onOpen={onOpenDraft}
                    />
                  ))}
                </Rows>
              </Box>
            )}
            {found && (
              <div className="flex flex-wrap gap-2.5 pr-1">
                {found.wishes.map((wish) => (
                  <button
                    key={wish}
                    className="printed-button min-h-12 bg-white px-3 text-left text-lg leading-tight"
                    disabled={task !== null}
                    onClick={() => planner.search(wish, false)}
                  >
                    {wish}
                  </button>
                ))}
                <button
                  className="printed-button min-h-12 bg-ink px-3 text-lg text-white"
                  disabled={task !== null}
                  onClick={() => planner.search("", false, true)}
                >
                  Other ideas
                </button>
              </div>
            )}
            {found && (
              <Extras spot={spot} portions={portions} planner={planner} />
            )}
            {(items.length > 0 || buy.length > 0) && (
              <ItemList
                items={items}
                buy={buy}
                onChange={(change, label) =>
                  planner.choose({ [label]: label }, change)
                }
                onClear={() => {
                  planner.cancel();
                  clear();
                }}
              />
            )}
            {(items.length > 0 || spot.said) &&
              (found === null || stale) &&
              !task && (
                <button
                  className="printed-button mr-1 min-h-18 bg-ink text-2xl text-white"
                  onClick={() => planner.submit()}
                >
                  {found ? "Look again" : "Show me ideas"}
                </button>
              )}
          </div>
        )}

        {unsaved.length > 0 && (
          <Box title="Not saved yet">
            <Rows>
              {unsaved.map((draft) => {
                const { recipe, minutes } = latestOf(draft);
                return (
                  <Row
                    key={draft.id}
                    title={recipe.title}
                    onClick={() => onOpenDraft(draft.id)}
                  >
                    <span>
                      Serves {recipe.servings}, about {minutes} min
                    </span>
                  </Row>
                );
              })}
            </Rows>
          </Box>
        )}

        {!owns && (here.recipes.length > 0 || sampleNotes) && (
          <Box title="Saved in this browser">
            <Rows>
              {here.recipes.map(({ id, recipe, parentId }) => (
                <Row
                  key={id}
                  title={recipe.title}
                  onClick={() => onOpenDish(id)}
                >
                  <span>
                    {parentId ? "Your version, serves" : "Serves"}{" "}
                    {recipe.servings}
                  </span>
                  {here.notes[id] && (
                    <span className="line-clamp-3 wrap-anywhere">
                      <b className="font-bold">Your note:</b>{" "}
                      {here.notes[id].join(" · ")}
                    </span>
                  )}
                </Row>
              ))}
              {sampleNotes && (
                <li className="px-4 py-3">
                  <button
                    className="block min-h-12 w-full text-left text-2xl leading-tight font-bold wrap-anywhere"
                    onClick={onOpenSample}
                  >
                    {sample.title}
                  </button>
                  <p className="wrap-anywhere">
                    <b className="font-bold">Your note:</b>{" "}
                    {sampleNotes.join(" · ")}
                  </p>
                  <button
                    className="mt-1 min-h-12 text-lg font-medium text-soft underline decoration-2 underline-offset-3"
                    onClick={() => keepNotes(null, [])}
                  >
                    Delete these notes from this browser
                  </button>
                </li>
              )}
            </Rows>
          </Box>
        )}

        {dishesFailed && (
          <Box title={owns ? "Your dishes" : "Recipes"} className="p-4">
            <p>
              {dishesFailed === "login"
                ? "Please sign in again."
                : owns
                  ? "Your dishes could not be loaded."
                  : "The recipes could not be loaded."}
            </p>
            <button
              className="min-h-12 font-bold underline decoration-2 underline-offset-3"
              onClick={dishesFailed === "login" ? onSignIn : onReloadDishes}
            >
              {dishesFailed === "login" ? "Sign in" : "Try again"}
            </button>
            {!owns && (
              <button
                className="block min-h-12 font-bold underline decoration-2 underline-offset-3"
                onClick={onOpenSample}
              >
                Try the sample recipe
              </button>
            )}
          </Box>
        )}
        {!dishesFailed && dishes === null && (
          <Box title={owns ? "Cook again" : "Recipes"} className="p-4">
            <p role="status" className="text-soft">
              {owns ? "Loading your dishes…" : "Loading the recipes…"}
            </p>
          </Box>
        )}
        {cooked.length > 0 && (
          <Box title="Cook again">
            <Rows>
              {shown.map((dish) => (
                <DishRow
                  key={dish.recipeId}
                  dish={dish}
                  photo={photos[dish.recipeId]}
                  onClick={() => onOpenDish(dish.recipeId)}
                />
              ))}
            </Rows>
            {shown.length < cooked.length && (
              <ShowAll count={cooked.length} onClick={() => setAll(true)} />
            )}
          </Box>
        )}
        {(uncooked.length > 0 || (!owns && dishes)) && (
          <Box title={owns ? "Not cooked yet" : "Recipes to cook"}>
            <Rows>
              {(allNew ? uncooked : uncooked.slice(0, FIRST_DISHES)).map(
                (dish) => (
                  <DishRow
                    key={dish.recipeId}
                    dish={dish}
                    photo={photos[dish.recipeId]}
                    onClick={() => onOpenDish(dish.recipeId)}
                  />
                ),
              )}
            </Rows>
            {!owns && !sampleListed && (
              <div className="border-t-2 border-ink first:border-t-0">
                <ul>
                  <Row title={sample.title} onClick={onOpenSample}>
                    <span>The sample recipe</span>
                  </Row>
                </ul>
              </div>
            )}
            {!allNew && uncooked.length > FIRST_DISHES && (
              <ShowAll
                count={uncooked.length}
                onClick={() => setAllNew(true)}
              />
            )}
          </Box>
        )}
        {owns && dishes?.length === 0 && (
          <Box title="Your dishes" className="p-4">
            <p>
              Nothing here yet. Every dish you save or cook lands here, with
              your notes for next time.
            </p>
            <button
              className="min-h-12 font-bold underline decoration-2 underline-offset-3"
              onClick={onOpenSample}
            >
              Try the sample recipe
            </button>
          </Box>
        )}

        <p className="text-lg leading-snug text-soft">{privacy[role]}</p>
      </div>
    </main>
  );
}

const onDevice =
  "Photos of your ingredients are not kept. Your list, your words and new suggestions stay on this device for up to 12 hours, and the AI gets them to answer you.";
const privacy: Record<Role, string> = {
  owner: `${onDevice} A recipe you save goes on the recipe site. What you said about it is kept with it, for you alone.`,
  guest: `${onDevice} What you save stays in this browser only.`,
  visitor: "What you save stays in this browser only.",
};

function ShowAll({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button
      className="min-h-14 w-full border-t-2 border-ink font-bold underline decoration-2 underline-offset-3 -outline-offset-6"
      onClick={onClick}
    >
      Show all {count}
    </button>
  );
}

/** A dish in one line. Written for cooking ahead, it holds several. */
function DirectionRow({
  direction: { title, note, minutes },
  drafts,
  onWrite,
  onOpen,
}: {
  direction: Direction;
  drafts: Draft[];
  onWrite: () => void;
  onOpen: (id: string) => void;
}) {
  const line = [note, `about ${minutes} min`].filter(Boolean).join(", ");
  if (drafts.length < 2) {
    const [draft] = drafts;
    return (
      <Row title={title} onClick={onWrite}>
        <span>
          {line}
          {draft && <b className="font-bold"> · {stateOf(draft)}</b>}
        </span>
      </Row>
    );
  }
  return (
    <>
      <li className="bg-ground px-4 py-3">
        <h3 className="text-2xl leading-tight font-bold wrap-anywhere">
          {title}
        </h3>
        <p>{line}</p>
      </li>
      {drafts.map((draft) => {
        const { recipe, minutes } = latestOf(draft);
        return (
          <Row
            key={draft.id}
            title={recipe.title}
            onClick={() => onOpen(draft.id)}
          >
            <span>
              Serves {recipe.servings}, about {minutes} min
              <b className="font-bold"> · {stateOf(draft)}</b>
            </span>
          </Row>
        );
      })}
    </>
  );
}

const stateOf = ({ versions }: Draft) =>
  valueOf(versions).recipeId ? "saved" : "recipe ready";

/** What else would go in, and what to do with too much of it. */
function Extras({
  spot: { items, buy, found, meals },
  portions,
  planner,
}: {
  spot: Spot;
  portions: number;
  planner: Planner;
}) {
  const { season, leftovers, enoughFor } = found!;
  const has = (name: string) => items.includes(name) || buy.includes(name);
  const rows = [
    ...leftovers
      .filter(({ name }) => !has(name))
      .map(({ name, from }) => ({
        name,
        text: `Left over from ${from}?`,
        action: "Still there",
        run: () =>
          planner.choose(
            { [`+${name}`]: `+ ${name}` },
            { items: cleanItems([...items, name]) },
          ),
      })),
    ...season
      .filter((name) => !has(name))
      .map((name) => ({
        name,
        text: "In season, goes well with it",
        action: "Buy it",
        run: () =>
          planner.choose(
            { [`+${name}`]: `+ ${name}` },
            { buy: cleanItems([...buy, name]) },
          ),
      })),
  ];
  // Twice what the meal takes: that is when cooking ahead pays off.
  if (meals === "one" && enoughFor !== null && enoughFor >= portions * 2) {
    rows.push({
      name: `Enough for about ${enoughFor} portions`,
      text: "You could cook for the next days, too.",
      action: "Meal prep",
      run: () => planner.choose({ meals: "Meal prep" }, { meals: "prep" }),
    });
  }
  if (rows.length === 0) return null;
  return (
    <Box title="Also possible">
      <ul className="divide-y-2 divide-ink">
        {rows.map(({ name, text, action, run }) => (
          <li key={name} className="flex items-center gap-3 px-4 py-3 pr-5">
            <p className="min-w-0 flex-1 wrap-anywhere">
              <b className="block font-bold">{name}</b>
              {text}
            </p>
            <button
              className="printed-button min-h-12 shrink-0 bg-white px-3 text-lg"
              aria-label={`${action}: ${name}`}
              onClick={run}
            >
              {action}
            </button>
          </li>
        ))}
      </ul>
    </Box>
  );
}
