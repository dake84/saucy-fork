import { useEffect, type CSSProperties } from "react";
import { Changes } from "./Changes";
import { DishPhoto } from "./DishPhoto";
import {
  arrange,
  findDishes,
  groundAt,
  photoGroundAt,
  tagLabels,
  tagLanguage,
  wideTiles,
  type Dish,
  type Version,
} from "./dishes";
import { ForkMark } from "./ForkMark";
import { Fork, Forward } from "./icons";
import { useLanguage, useText } from "./language";
import { Link } from "./Link";
import { RatingSummary } from "./RatingSummary";
import { filterCookbook, forksPath, recipePath } from "./router";
import { breakable, guessLanguage, longestWord } from "./text";

/**
 * How wide a tile shows its photo, by the columns of `.bento`. A wide tile's
 * photo is higher than its column is wide, so its height counts.
 */
const photoSizes = {
  narrow:
    "(width >= 76rem) 23rem, (width >= 66rem) 33vw, (width >= 44rem) 50vw, calc(100vw - 2.875rem)",
  wide: "(width >= 44rem) 28rem, calc(100vw - 2.875rem)",
};

/** Leads to a version, above the link that covers the whole tile. */
const forkLink =
  "fork relative z-10 rounded-lg font-bold focus-visible:outline-offset-1";

/** What a version is called next to its dish: versions often share the title. */
function VersionName({
  version: { title, renamed, changes },
  limit,
  lang,
}: {
  version: Version;
  limit: number;
  lang: string;
}) {
  return renamed ? (
    <span lang={lang}>{title}</span>
  ) : (
    <Changes changes={changes} limit={limit} lang={lang} />
  );
}

function ForkRows({ forks, lang }: { forks: Version[]; lang: string }) {
  return (
    <ol className="grid gap-1.5">
      {forks.map((fork, index) => (
        <li key={fork._id}>
          <Link
            to={recipePath(fork._id)}
            className={`${forkLink} flex min-h-11 flex-wrap items-center gap-2.5 bg-ground px-2.5 py-1.5 text-lg leading-tight hover:bg-yolk`}
          >
            <ForkMark version={fork} index={index} />
            <span className="min-w-[min(8rem,100%)] flex-1 wrap-anywhere @max-[18rem]/page:min-w-full">
              <VersionName version={fork} limit={2} lang={lang} />
            </span>
            <RatingSummary rating={fork.rating} />
          </Link>
        </li>
      ))}
    </ol>
  );
}

function ForkPills({ forks, lang }: { forks: Version[]; lang: string }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {forks.map((fork) => (
        <li key={fork._id} className="max-w-full">
          <Link
            to={recipePath(fork._id)}
            className={`${forkLink} flex min-h-11 items-center gap-1.5 border-2 border-ink bg-ground px-2 py-1 leading-tight hover:bg-yolk`}
          >
            <Fork className="size-4" />
            <span className="min-w-0 wrap-anywhere">
              <VersionName version={fork} limit={1} lang={lang} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Tile({
  dish,
  index,
  position,
  wide,
  moves,
  first,
}: {
  dish: Dish;
  index: number;
  /** Visible slot in the current grid, so adjacent photos never share a ground. */
  position: number;
  wide: boolean;
  moves: boolean;
  /** Has the first photo on the page. */
  first: boolean;
}) {
  const t = useText();
  const language = useLanguage();
  const lang = dish.language ?? guessLanguage(dish.words.join(" "));
  const forks = dish.topForks.slice(0, wide ? 3 : 2);
  const more = dish.forkCount - forks.length;
  const labels = dish.tags.map(
    (name, index) => dish.tagLabels?.[index] ?? name,
  );
  return (
    <article className={`tile ${wide ? "tile-wide" : ""}`}>
      <DishPhoto
        image={dish.image}
        ingredients={dish.firstIngredients}
        ground={groundAt(index)}
        photoGround={photoGroundAt(position)}
        sizes={wide ? photoSizes.wide : photoSizes.narrow}
        eager={index < 3}
        priority={first}
        moves={moves}
        lang={lang}
      />
      <div className="tile-text flex min-w-0 flex-col gap-5 p-gutter">
        <div>
          <h2
            className={`tile-title words leading-[1.06] font-extrabold tracking-[-0.01em] ${wide ? "[--largest:1.875rem] lg:[--largest:2.25rem]" : "[--largest:1.625rem]"}`}
            lang={lang}
            style={
              {
                "--longest": longestWord(dish.title),
                viewTransitionName: moves ? "dish-title" : undefined,
              } as CSSProperties
            }
          >
            <Link
              to={recipePath(dish._id)}
              opens={dish._id}
              className="dish-link outline-none after:absolute after:inset-0"
            >
              {breakable(dish.title)}
            </Link>
          </h2>
          <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-lg leading-tight font-bold text-soft">
            <span className="contents text-chilli">
              <RatingSummary rating={dish.rating} withCount />
            </span>
            <span>{t.servings(dish.servings)}</span>
            {labels.slice(0, 2).map((label, index) => (
              <span
                key={dish.tags[index]}
                lang={tagLanguage(dish.tags[index], label, language)}
              >
                {label}
              </span>
            ))}
          </p>
        </div>
        <div className="mt-auto grid gap-2.5 border-t-2 border-rule pt-3.5">
          {forks.length === 0 ? (
            <p className="text-lg text-soft">{t.noForks}</p>
          ) : wide ? (
            <ForkRows forks={forks} lang={lang} />
          ) : (
            <ForkPills forks={forks} lang={lang} />
          )}
          {more > 0 && (
            <Link
              to={forksPath(dish._id)}
              opens={dish._id}
              className={`${forkLink} -my-1.5 flex min-h-11 items-center gap-1.5 justify-self-start text-lg leading-tight text-chilli hover:underline hover:decoration-2 hover:underline-offset-4`}
            >
              {t.moreForks(more)}
              <Forward className="size-4.5" />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

function LoadingTiles() {
  const t = useText();
  return (
    <div className="bento" role="status" aria-label={t.loadingRecipes}>
      {[0, 1, 2, 3, 4].map((index) => (
        <div key={index} className={`tile ${index ? "" : "tile-wide"}`}>
          <div className="photo skeleton rounded-none!" />
          <div className="grid content-start gap-3 p-5">
            <div className="skeleton h-7 w-11/12" />
            <div className="skeleton h-7 w-2/3" />
            <div className="skeleton h-5 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CookbookPage({
  dishes: published,
  search,
  tag,
  opened,
}: {
  dishes: Dish[] | undefined;
  search: string;
  tag: string;
  opened: string | null;
}) {
  const t = useText();
  useEffect(() => {
    document.title = t.siteTitle;
  }, [t]);

  if (!published) return <LoadingTiles />;
  if (published.length === 0) {
    return (
      <section className="mx-auto max-w-2xl py-10 text-center">
        <img
          src={`${import.meta.env.BASE_URL}sous-chef-hero.webp`}
          alt=""
          width={200}
          height={200}
          className="mx-auto"
        />
        <h2 className="words mt-6 text-[min(3rem,13vw)] leading-none font-extrabold">
          {t.nothingPublished}
        </h2>
        <p className="mt-4 text-xl leading-snug text-pretty">
          {t.nothingPublishedText}
        </p>
      </section>
    );
  }

  const filtered = search.trim() !== "" || tag !== "";
  const all = arrange(published);
  const found = findDishes(all, search, tag);
  const wide = wideTiles(found);
  const firstPhoto = found.find((dish) => dish.image);
  const label = (tag && tagLabels(published).get(tag)) || tag;
  return (
    <>
      <p
        role="status"
        className={
          filtered && found.length > 0
            ? "mb-5 flex flex-wrap items-center gap-x-4 text-xl font-bold"
            : "sr-only"
        }
      >
        {filtered && (
          <>
            {t.found(found.length, label, search.trim())}
            {found.length > 0 && (
              <button
                className="text-link min-h-11"
                onClick={() => filterCookbook("", "")}
              >
                {t.showAll}
              </button>
            )}
          </>
        )}
      </p>
      {found.length === 0 ? (
        <section className="mx-auto max-w-2xl py-14 text-center">
          <h2 className="words text-4xl leading-none font-extrabold sm:text-5xl">
            {t.noMatch(search.trim(), label)}
          </h2>
          <p className="mt-4 text-xl leading-snug text-pretty">
            {t.searchHint}
          </p>
          <button
            className="printed-button mt-8 min-h-14 bg-white px-6 text-xl"
            onClick={() => filterCookbook("", "")}
          >
            {t.showAllDishes}
          </button>
        </section>
      ) : (
        <div className="bento">
          {found.map((dish, position) => (
            <Tile
              key={dish._id}
              dish={dish}
              index={all.indexOf(dish)}
              position={position}
              wide={wide.has(dish)}
              moves={opened === dish._id}
              first={dish === firstPhoto}
            />
          ))}
        </div>
      )}
    </>
  );
}
