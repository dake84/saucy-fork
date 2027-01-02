import { api } from "@saucy-fork/backend/api";
import { parseLink, siteName } from "@saucy-fork/backend/planning";
import { useQuery } from "convex/react";
import { useEffect, useState, type CSSProperties } from "react";
import { Changes } from "./Changes";
import { DishPhoto } from "./DishPhoto";
import {
  groundAt,
  leadingIngredients,
  photoGroundAt,
  tagLanguage,
  type Dish,
  type Ground,
  type PhotoGround,
  type Recipe,
  type Version,
} from "./dishes";
import { ForkMark } from "./ForkMark";
import { Check, CopyLink, Down, Fork, Pan, Stopwatch } from "./icons";
import { useLanguage, useText } from "./language";
import { cookUrl } from "./kitchen";
import { Link } from "./Link";
import { RatingSummary } from "./RatingSummary";
import { Reviews } from "./Reviews";
import { recipePath, tagPath } from "./router";
import {
  breakable,
  duration,
  guessLanguage,
  longestWord,
  markIngredients,
  unbroken,
  unbrokenAmount,
} from "./text";
import { useLatest } from "./useLatest";

const inner = "mx-auto w-full max-w-[76rem] px-gutter md:px-8 lg:px-12";

/** What the cookbook already knows, shown while the recipe loads. */
type Heading = Pick<
  Recipe,
  | "_id"
  | "title"
  | "servings"
  | "tags"
  | "tagLabels"
  | "language"
  | "image"
  | "rating"
> & { firstIngredients: string[] };

function CopyLinkButton() {
  const t = useText();
  const [result, setResult] = useState<"" | "copied" | "failed">("");
  useEffect(() => {
    if (!result) return;
    const timeout = setTimeout(() => setResult(""), 2500);
    return () => clearTimeout(timeout);
  }, [result]);
  return (
    <button
      className="printed-button words min-h-14 max-w-full bg-white px-4 text-xl text-ink"
      onClick={() => {
        const address = location.origin + location.pathname;
        // The clipboard is missing on plain http.
        const copying = navigator.clipboard
          ? navigator.clipboard.writeText(address)
          : Promise.reject(new Error("No clipboard"));
        copying.then(
          () => setResult("copied"),
          () => setResult("failed"),
        );
      }}
    >
      {result === "copied" ? <Check /> : <CopyLink />}
      <span role="status">
        {result === "copied"
          ? t.linkCopied
          : result === "failed"
            ? t.copyFailed
            : t.copyLink}
      </span>
    </button>
  );
}

function RecipeHeader({
  heading,
  recipe,
  ground,
  photoGround,
  lang,
}: {
  heading: Heading;
  recipe: Recipe | undefined;
  ground: Ground;
  photoGround: PhotoGround;
  lang: string;
}) {
  const t = useText();
  const language = useLanguage();
  const { title } = heading;
  // Missing from a backend that imports no links.
  const source = parseLink(recipe?.sourceUrl);
  const forks = recipe?.versions.length ?? 0;
  return (
    <header className="on-chilli bg-chilli text-white">
      <div
        className={`${inner} grid grid-cols-[minmax(0,1fr)] gap-y-8 pt-7 md:pt-10 @min-[48rem]/page:grid-cols-[minmax(0,1fr)_17rem] @min-[48rem]/page:gap-x-9 @min-[64rem]/page:grid-cols-[minmax(0,1fr)_27rem] @min-[64rem]/page:gap-x-12`}
      >
        <div
          className={`min-w-0 @min-[48rem]/page:pb-12 ${heading.image ? "" : "pb-9"}`}
        >
          <div
            className="dish-title"
            style={
              {
                "--longest": longestWord(title),
                "--largest": title.length > 60 ? "3.25rem" : "4.5rem",
              } as CSSProperties
            }
          >
            <h1
              data-page-start
              tabIndex={-1}
              lang={lang}
              className="words w-fit leading-[1.02] font-extrabold tracking-[-0.015em]"
              style={{ viewTransitionName: "dish-title" }}
            >
              {breakable(title)}
            </h1>
          </div>
          {recipe?.head && (
            <div className="mt-4 text-lg leading-snug font-bold">
              <p>
                <Fork className="mr-2 inline size-5 align-[-0.2em]" />
                {recipe.head.isOriginal ? t.forkedFrom : t.otherVersionOf}{" "}
                <Link
                  to={recipePath(recipe.head._id)}
                  className="text-link words"
                  lang={lang}
                >
                  {recipe.head.title}
                </Link>
              </p>
              {recipe.changes && (
                <p className="mt-1.5 w-fit rounded-lg wrap-anywhere bg-yolk px-2.5 py-1 text-ink">
                  <Changes changes={recipe.changes} limit={6} lang={lang} />
                </p>
              )}
            </div>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1 text-xl font-bold">
            {heading.rating && (
              <a
                href="#reviews"
                className="inline-flex min-h-11 items-center hover:underline"
              >
                <RatingSummary rating={heading.rating} withCount />
              </a>
            )}
            <span>{t.servings(heading.servings)}</span>
            {recipe?.cook && (
              <span className="words">
                {t.byCook} <span lang="">{recipe.cook}</span>
              </span>
            )}
            {forks > 0 && !recipe?.head && (
              <a
                href="#forks"
                className="inline-flex min-h-11 items-center gap-1.5 hover:underline"
              >
                <Fork className="size-5" />
                {t.forkCount(forks)}
              </a>
            )}
            {heading.tags.map((tag, index) => {
              const label = heading.tagLabels?.[index] ?? tag;
              return (
                <Link
                  key={tag}
                  to={tagPath(tag)}
                  className="text-link inline-flex min-h-11 items-center"
                  lang={tagLanguage(tag, label, language)}
                >
                  {label}
                </Link>
              );
            })}
          </div>
          {source && (
            <p className="mt-2 text-lg leading-snug">
              <a
                href={source}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="text-link words inline-flex min-h-11 items-center wrap-anywhere"
              >
                {t.inspiredBy} {siteName(source)}
              </a>
            </p>
          )}
          {recipe && !recipe.cooked && (
            <p className="mt-3 w-fit rounded-lg bg-yolk px-2.5 py-1 text-lg leading-snug font-bold text-ink">
              {t.notCooked}
            </p>
          )}
          <div className="no-print mt-6 flex flex-wrap gap-3 sm:gap-4">
            <a
              href={cookUrl(heading._id)}
              className="printed-button words min-h-14 max-w-full bg-yolk px-5 text-2xl font-extrabold! text-ink sm:px-6 @max-[18rem]/page:px-2 @max-[18rem]/page:text-xl"
            >
              <Pan className="size-7 @max-[18rem]/page:hidden" />
              {t.cookThis}
            </a>
            <CopyLinkButton />
          </div>
          <p className="no-print mt-4 text-lg leading-snug">{t.cookNote}</p>
        </div>
        <DishPhoto
          image={heading.image}
          ingredients={heading.firstIngredients}
          ground={ground}
          photoGround={photoGround}
          alt={title}
          lang={lang}
          sizes="(width >= 64rem) 27rem, (width >= 48rem) 20rem, calc(100vw - 2.875rem)"
          priority
          moves
          className={`-mb-10 h-60 rounded-xl border-3 border-ink shadow-[5px_5px_0_var(--color-ink)] [--cap:3rem] @min-[48rem]/page:-mb-12 @min-[48rem]/page:h-auto @min-[48rem]/page:min-h-80 @min-[48rem]/page:@max-[64rem]/page:self-end @min-[64rem]/page:[--cap:4.75rem] ${
            // On a phone the ingredients themselves follow right away.
            heading.image ? "" : "@max-[48rem]/page:hidden"
          }`}
        />
      </div>
    </header>
  );
}

/** The best three, and all others on demand. */
function Forks({
  recipe,
  lang,
  allForks,
}: {
  recipe: Recipe;
  lang: string;
  /** Starts with the whole list open. */
  allForks: boolean;
}) {
  const t = useText();
  const [all, setAll] = useState(allForks);
  useEffect(() => {
    // The router has scrolled here already, unless the recipe came later.
    if (allForks && scrollY === 0) {
      document.getElementById("forks")?.scrollIntoView();
    }
  }, [allForks]);
  const { versions, head } = recipe;
  if (versions.length === 0) return null;
  const shown = all ? versions : versions.slice(0, 3);
  const name = head ? t.otherVersions : t.forks;
  return (
    <section id="forks" aria-label={name} className="no-print">
      <h2 className="tab text-xl font-bold">
        {name} ({t.number(versions.length)})
      </h2>
      <div className="box overflow-hidden">
        <ol
          className={`-mt-0.5 -ml-0.5 grid grid-cols-[minmax(0,1fr)] ${["", "@min-[64rem]/page:grid-cols-2"][versions.length - 1] ?? "@min-[64rem]/page:grid-cols-3"}`}
        >
          {shown.map((version, index) => (
            <VersionCell
              key={version._id}
              version={version}
              index={head ? null : index}
              lang={lang}
            />
          ))}
        </ol>
        {versions.length > 3 && (
          <button
            className="flex min-h-12 w-full items-center justify-center gap-2 border-t-2 border-ink text-lg font-bold hover:bg-ground focus-visible:-outline-offset-4"
            aria-expanded={all}
            onClick={() => setAll(!all)}
          >
            {all ? t.showFewer : t.showAllVersions(versions.length)}
            <Down className={`size-5 ${all ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
    </section>
  );
}

function VersionCell({
  version,
  index,
  lang,
}: {
  version: Version;
  index: number | null;
  lang: string;
}) {
  const { title, renamed, changes } = version;
  const described = <Changes changes={changes} limit={3} lang={lang} />;
  return (
    <li className="-mr-0.5 -mb-0.5 border-2 border-ink">
      <Link
        to={recipePath(version._id)}
        className="flex h-full flex-wrap items-start gap-2.5 px-4 py-3 text-lg leading-snug hover:bg-yolk focus-visible:-outline-offset-4"
      >
        <ForkMark version={version} index={index} />
        <span className="min-w-[min(8rem,100%)] flex-1 wrap-anywhere @max-[18rem]/page:min-w-full">
          <b className="block font-bold" lang={renamed ? lang : undefined}>
            {renamed ? title : described}
          </b>
          {renamed && <span className="block">{described}</span>}
        </span>
        <RatingSummary rating={version.rating} />
      </Link>
    </li>
  );
}

function Ingredients({ recipe, lang }: { recipe: Recipe; lang: string }) {
  const t = useText();
  const { ingredients, servings } = recipe;
  if (ingredients.length === 0) return null;
  return (
    // Stays beside the steps, unless it is too long to be seen as a whole.
    <section
      aria-labelledby="ingredients"
      className={
        ingredients.length <= 12
          ? "self-start @min-[64rem]/page:sticky @min-[64rem]/page:top-23"
          : ""
      }
    >
      <h2 id="ingredients" className="tab text-xl font-bold">
        {t.forServings(servings)}
        <span className="sr-only">: {t.ingredients}</span>
      </h2>
      <ul className="box divide-y-2 divide-ink" lang={lang}>
        {ingredients.map(({ name, amount }) => (
          <li
            key={name}
            className="flex flex-wrap items-baseline gap-x-4 px-[min(1rem,5vw)] py-2.5 text-xl leading-tight"
          >
            {/* The name keeps a readable width, and its words stay whole. An amount
                too long to stand beside it goes below, and breaks only if wider
                than the list. */}
            <span className="words max-w-full flex-1 basis-[min(8rem,100%)] wrap-break-word!">
              {name}
            </span>
            <span className="ml-auto max-w-full text-right font-extrabold wrap-break-word">
              {unbrokenAmount(amount)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Steps({ recipe, lang }: { recipe: Recipe; lang: string }) {
  const t = useText();
  const language = useLanguage();
  const amounts = new Map(
    recipe.ingredients.map(({ name, amount }) => [name, amount]),
  );
  return (
    <section aria-labelledby="steps" className="min-w-0">
      <h2 id="steps" className="tab text-xl font-bold">
        {t.steps}
      </h2>
      <ol
        className="box divide-y-2 divide-rule px-[min(1rem,5vw)] sm:px-7"
        lang={lang}
      >
        {recipe.steps.map(({ text, uses, timer }, index) => (
          <li
            key={index}
            className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 py-5 sm:gap-x-6 sm:py-7 @max-[18rem]/page:grid-cols-[minmax(0,1fr)] @max-[18rem]/page:gap-y-3"
          >
            <span
              aria-hidden="true"
              className="grid size-10 place-items-center rounded-lg bg-ink text-2xl leading-none font-extrabold text-white"
            >
              {index + 1}
            </span>
            <div className="max-w-[60ch] pt-0.5">
              <p className="words text-[1.375rem] leading-[1.45] text-pretty whitespace-pre-line sm:text-2xl sm:leading-[1.45]">
                {markIngredients(text, uses, [...amounts.keys()]).map(
                  (piece, at) =>
                    piece.needed ? (
                      <mark key={at} className="needed font-bold">
                        {piece.text}
                      </mark>
                    ) : (
                      piece.text
                    ),
                )}
              </p>
              {uses.length > 0 && (
                <p className="words mt-2.5 text-lg leading-snug text-soft">
                  {uses
                    .map((name) =>
                      `${unbroken(amounts.get(name) ?? "")} ${name}`.trim(),
                    )
                    .join(", ")}
                </p>
              )}
              {timer && (
                <p className="timer mt-3.5 inline-flex max-w-full items-center gap-2 px-2.5 py-1 text-lg leading-tight font-extrabold">
                  <Stopwatch className="size-5.5" />
                  <span className="words min-w-0">
                    <span lang={language}>{duration(t, timer.minutes)}</span> ·{" "}
                    {timer.label}
                  </span>
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function NotPublished() {
  const t = useText();
  useEffect(() => {
    document.title = `${t.recipeNotFound} · Saucy Fork`;
  }, [t]);
  return (
    <section className="mx-auto max-w-2xl px-5 py-20 text-center">
      <h1
        data-page-start
        tabIndex={-1}
        className="words text-[min(3rem,12vw)] leading-none font-extrabold"
      >
        {t.notPublished}
      </h1>
      <p className="mt-4 text-xl leading-snug text-pretty">
        {t.notPublishedText}
      </p>
      <Link
        to="/"
        className="printed-button mt-8 min-h-14 bg-ink px-6 text-xl text-white"
      >
        {t.seeAllDishes}
      </Link>
    </section>
  );
}

function LoadingHeader() {
  const t = useText();
  return (
    <div className="bg-chilli" role="status" aria-label={t.loadingRecipe}>
      <div className={`${inner} grid gap-5 py-16`}>
        <div className="skeleton h-14 w-4/5 bg-white/30!" />
        <div className="skeleton h-14 w-1/2 bg-white/30!" />
        <div className="skeleton h-7 w-1/3 bg-white/30!" />
      </div>
    </div>
  );
}

function LoadingBody() {
  const t = useText();
  return (
    <div
      className="grid grid-cols-[minmax(0,1fr)] gap-10 @min-[64rem]/page:grid-cols-[21rem_minmax(0,1fr)]"
      role="status"
      aria-label={t.loadingRecipeBody}
    >
      {[0, 1].map((column) => (
        <div key={column} className="box grid content-start gap-4 p-6">
          {[0, 1, 2, 3, 4].map((line) => (
            <div key={line} className="skeleton h-7" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function RecipePage({
  recipeId,
  allForks,
  dishes,
}: {
  recipeId: string;
  allForks: boolean;
  /** In the order of the cookbook. */
  dishes: Dish[] | undefined;
}) {
  const language = useLanguage();
  const recipe = useLatest(
    useQuery(api.site.recipe, { recipeId, lang: language }),
  );
  const at = dishes?.findIndex(({ _id }) => _id === recipeId) ?? -1;
  const heading: Heading | undefined = recipe
    ? {
        ...recipe,
        firstIngredients: leadingIngredients(recipe),
      }
    : dishes?.[at];

  const title = heading?.title;
  useEffect(() => {
    if (title) document.title = `${title} · Saucy Fork`;
  }, [title]);

  if (recipe === null) return <NotPublished />;
  if (!heading) return <LoadingHeader />;

  const lang =
    recipe?.language ??
    heading.language ??
    guessLanguage(
      recipe
        ? [recipe.title, ...recipe.steps.map(({ text }) => text)].join(" ")
        : heading.title,
    );
  // Chilli would vanish in the header.
  const ground = groundAt(at);
  const photoGround = photoGroundAt(at);
  return (
    <article>
      <RecipeHeader
        heading={heading}
        recipe={recipe}
        ground={ground === "chilli" ? "yolk" : ground}
        photoGround={photoGround === "chilli" ? "yolk" : photoGround}
        lang={lang}
      />
      <div
        className={`${inner} grid grid-cols-[minmax(0,1fr)] gap-12 pb-20 lg:gap-14 @min-[48rem]/page:pt-22 ${heading.image ? "pt-20" : "pt-9"}`}
      >
        {recipe ? (
          <>
            <Forks recipe={recipe} lang={lang} allForks={allForks} />
            <div className="grid grid-cols-[minmax(0,1fr)] gap-10 @min-[64rem]/page:grid-cols-[21rem_minmax(0,1fr)] @min-[64rem]/page:gap-12">
              <Ingredients recipe={recipe} lang={lang} />
              <Steps recipe={recipe} lang={lang} />
            </div>
            <Reviews recipe={recipe} />
          </>
        ) : (
          <LoadingBody />
        )}
      </div>
    </article>
  );
}
