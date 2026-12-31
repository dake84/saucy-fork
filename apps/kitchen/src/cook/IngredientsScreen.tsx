import { markAmounts, type Versions } from "./changes";
import { BackButton } from "./BackButton";
import { Amounts } from "./Marked";

export function IngredientsScreen({
  versions,
  changes,
  onHome,
}: {
  versions: Versions;
  changes: number;
  onHome: () => void;
}) {
  const { title, servings, steps } = versions.current;
  return (
    <>
      <header className="on-chilli bg-chilli pt-[max(0.75rem,env(safe-area-inset-top))] pb-16 text-white">
        <div className="mx-auto max-w-5xl px-4">
          <BackButton onClick={onHome}>All dishes</BackButton>
          <h1 className="mt-2 max-w-[16ch] text-5xl leading-[1.02] font-extrabold text-balance wrap-anywhere sm:text-7xl short:text-5xl">
            {title}
          </h1>
          <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-2xl font-bold">
            <span>Serves {servings}</span>
            <span>{steps.length} steps</span>
            {changes > 0 && <ChangeCount changes={changes} />}
          </p>
        </div>
      </header>
      <div className="mx-auto -mt-10 w-full max-w-5xl px-4 pb-6">
        <Amounts title="Ingredients" cells={markAmounts(versions)} />
      </div>
    </>
  );
}

export function ChangeCount({ changes }: { changes: number }) {
  return (
    <span className="rounded-md bg-yolk px-2 text-lg leading-snug font-bold text-ink">
      {changes} {changes === 1 ? "change" : "changes"}
    </span>
  );
}
