import { sameStep, type CookRecipe } from "@saucy-fork/backend/cooking";
import type { FormEvent, ReactNode } from "react";
import { listDifferences, markStep } from "./changes";
import { Close } from "./icons";
import { StepText } from "./Marked";

const submitted = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  const form = event.currentTarget;
  const text = (new FormData(form).get("text") as string).trim();
  form.reset();
  return text;
};

function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="tab text-2xl font-bold">{title}</h2>
      <div className="-mt-px grid grid-cols-1 gap-3 rounded-xl rounded-tl-none border-3 border-ink bg-white p-4 text-xl leading-snug">
        {children}
      </div>
    </section>
  );
}

function Kept({
  children,
  label,
  onRemove,
}: {
  children: ReactNode;
  label: string;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-2 border-b-2 border-ink pb-1 font-bold">
      <span className="min-w-0 flex-1 wrap-anywhere">{children}</span>
      <button
        className="grid size-12 shrink-0 place-items-center"
        aria-label={label}
        onClick={onRemove}
      >
        <Close className="size-5" />
      </button>
    </div>
  );
}

export function ClosingScreen({
  original,
  recipe,
  changed,
  notes,
  draft,
  publish,
  canSaveIdea,
  onAddNote,
  onRemoveNote,
  onLeftovers,
  onSaveIdea,
  onRemoveDraft,
  onPublish,
}: {
  original: CookRecipe;
  recipe: CookRecipe;
  changed: boolean;
  notes: string[];
  draft: CookRecipe | null;
  publish: boolean;
  /** The sous-chef has answered a question about leftovers. */
  canSaveIdea: boolean;
  onAddNote: (text: string) => void;
  onRemoveNote: (index: number) => void;
  onLeftovers: (text: string) => void;
  onSaveIdea: () => void;
  onRemoveDraft: () => void;
  onPublish: (publish: boolean) => void;
}) {
  return (
    <>
      <header className="bg-chilli pt-[max(1.5rem,env(safe-area-inset-top))] pb-14 text-white">
        <div className="mx-auto max-w-3xl px-4">
          <h1 className="text-6xl leading-none font-extrabold">Cooked.</h1>
          <p className="mt-2 text-xl leading-snug font-bold wrap-anywhere">
            {recipe.title}
          </p>
        </div>
      </header>
      <div className="mx-auto -mt-9 grid w-full max-w-3xl grid-cols-1 gap-6 px-4 pb-6">
        <Topic title="Next time">
          {notes.map((note, index) => (
            <Kept
              key={`${index} ${note}`}
              label={`Remove note: ${note}`}
              onRemove={() => onRemoveNote(index)}
            >
              {note}
            </Kept>
          ))}
          <form
            className="flex gap-3 pr-1"
            onSubmit={(event) => {
              const text = submitted(event);
              if (text) onAddNote(text);
            }}
          >
            <input
              name="text"
              className="field"
              maxLength={500}
              autoComplete="off"
              aria-label="Note for next time"
              placeholder="Your note"
            />
            <button
              className="printed-button bg-white px-4"
              disabled={notes.length >= 20}
            >
              Note
            </button>
          </form>
        </Topic>

        <Topic title="Leftovers">
          {draft && (
            <Kept label="Remove the draft" onRemove={onRemoveDraft}>
              Draft recipe: {draft.title}
            </Kept>
          )}
          <form
            className="flex gap-3 pr-1"
            onSubmit={(event) => {
              const text = submitted(event);
              if (text) onLeftovers(text);
            }}
          >
            <input
              name="text"
              className="field"
              maxLength={500}
              autoComplete="off"
              aria-label="What is left, cooked or raw"
              placeholder="What is left?"
            />
            <button className="printed-button bg-white px-4">Ask</button>
          </form>
          {canSaveIdea && !draft && (
            <button
              className="printed-button mr-1 min-h-14 bg-white px-4"
              onClick={onSaveIdea}
            >
              Save the idea as a draft recipe
            </button>
          )}
        </Topic>

        {changed ? (
          <Topic title="Your version">
            <ul className="grid gap-1.5 font-bold">
              {listDifferences(original, recipe)
                .filter((difference) => difference.kind === "amount")
                .map(({ text }) => (
                  <li key={text} className="wrap-anywhere">
                    {text}
                  </li>
                ))}
            </ul>
            <ol className="grid gap-3">
              {recipe.steps.map(
                (step, index) =>
                  !sameStep(original.steps[index], step) && (
                    <li key={index} className="flex gap-3 leading-[1.4]">
                      <b className="grid h-8 min-w-8 place-items-center rounded-md bg-ink text-white">
                        {index + 1}
                      </b>
                      <p className="min-w-0 flex-1 wrap-anywhere">
                        <StepText
                          pieces={markStep(
                            { original, current: recipe, proposed: null },
                            index,
                          )}
                          pressing={false}
                        />
                      </p>
                    </li>
                  ),
              )}
            </ol>
            <fieldset className="grid gap-1 border-t-2 border-ink pt-3">
              <legend className="float-left w-full text-2xl font-bold">
                Publish this version?
              </legend>
              <Choice checked={!publish} onChange={() => onPublish(false)}>
                Keep it private
              </Choice>
              <Choice checked={publish} onChange={() => onPublish(true)}>
                Publish it on the recipe site. Notes stay private.
              </Choice>
            </fieldset>
          </Topic>
        ) : (
          <p className="text-xl leading-snug">
            Cooked as written, so there is no new version.
          </p>
        )}
      </div>
    </>
  );
}

function Choice({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 font-bold">
      <input
        type="radio"
        name="publish"
        className="size-6 shrink-0"
        checked={checked}
        onChange={onChange}
      />
      {children}
    </label>
  );
}

export function SavedScreen({
  changed,
  publish,
  notes,
  draft,
}: {
  changed: boolean;
  publish: boolean;
  notes: string[];
  draft: CookRecipe | null;
}) {
  const saved = [
    !changed
      ? "Cooked as written"
      : publish
        ? "Your version, published"
        : "Your version, private",
    notes.length === 1 && "1 note for next time",
    notes.length > 1 && `${notes.length} notes for next time`,
    draft && `Draft recipe: ${draft.title}`,
  ].filter(Boolean);
  return (
    <div className="on-chilli grid flex-1 content-center bg-chilli px-6 py-12 text-white">
      <div className="mx-auto w-full max-w-3xl">
        <h1 className="text-7xl leading-none font-extrabold">Saved.</h1>
        <ul className="mt-6 divide-y-2 divide-white border-y-2 border-white text-2xl leading-snug font-bold">
          {saved.map((line) => (
            <li key={line as string} className="py-3 wrap-anywhere">
              {line}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
