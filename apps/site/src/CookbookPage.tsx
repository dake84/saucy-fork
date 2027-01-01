import { useEffect, type CSSProperties } from "react";
import { DishPhoto } from "./DishPhoto";
import {
  arrange,
  findDishes,
  groundAt,
  versionLabel,
  wideTiles,
  type Dish,
  type Version,
} from "./dishes";
import { ForkMark } from "./ForkMark";
import { Fork, Forward } from "./icons";
import { Link } from "./Link";
import { RatingSummary } from "./RatingSummary";
import { filterCookbook, forksPath, recipePath } from "./router";
import { breakable, count, guessLanguage, longestWord } from "./text";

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

function ForkRows({ forks }: { forks: Version[] }) {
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
              {versionLabel(fork)}
            </span>
            <RatingSummary rating={fork.rating} />
          </Link>
        </li>
      ))}
    </ol>
  );
}

function ForkPills({ forks }: { forks: Version[] }) {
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
              {versionLabel(fork, 1)}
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
  wide,
  moves,
  first,
}: {
  dish: Dish;
  index: number;
  wide: boolean;
  moves: boolean;
  /** Has the first photo on the page. */
  first: boolean;
}) {
  const forks = dish.topForks.slice(0, wide ? 3 : 2);
  const more = dish.forkCount - forks.length;
  const labels = dish.tags.map(
    (name, index) => dish.tagLabels?.[index] ?? name,
  );
  return (
    <article
      className={`tile ${wide ? "tile-wide" : ""}`}
      lang={dish.language ?? guessLanguage(dish.words.join(" "))}
    >
      <DishPhoto
        image={dish.image}
        ingredients={dish.firstIngredients}
        ground={groundAt(index)}
        sizes={wide ? photoSizes.wide : photoSizes.narrow}
        eager={index < 3}
        priority={first}
        moves={moves}
      />
      <div className="tile-text flex min-w-0 flex-col gap-5 p-gutter">
        <div>
          <h2
            className={`tile-title words leading-[1.06] font-extrabold tracking-[-0.01em] ${wide ? "[--largest:1.875rem] lg:[--largest:2.25rem]" : "[--largest:1.625rem]"}`}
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
          <p
            className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-lg leading-tight font-bold text-soft"
            lang="en"
          >
            <span className="contents text-chilli">
              <RatingSummary rating={dish.rating} withCount />
            </span>
            <span>{count(dish.servings, "serving")}</span>
            {labels.slice(0, 2).map((label, index) => (
              <span
                key={dish.tags[index]}
                lang={label === dish.tags[index] ? undefined : "de"}
              >
                {label}
              </span>
            ))}
          </p>
        </div>
        <div className="mt-auto grid gap-2.5 border-t-2 border-rule pt-3.5">
          {forks.length === 0 ? (
            <p className="text-lg text-soft" lang="en">
              No forks yet
            </p>
          ) : wide ? (
            <ForkRows forks={forks} />
          ) : (
            <ForkPills forks={forks} />
          )}
          {more > 0 && (
            <Link
              to={forksPath(dish._id)}
              opens={dish._id}
              className={`${forkLink} -my-1.5 flex min-h-11 items-center gap-1.5 justify-self-start text-lg leading-tight text-chilli hover:underline hover:decoration-2 hover:underline-offset-4`}
              lang="en"
            >
              {count(more, "more fork")}
              <Forward className="size-4.5" />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

function LoadingTiles() {
  return (
    <div className="bento" role="status" aria-label="Loading the recipes">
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
  useEffect(() => {
    document.title = "Saucy Fork: recipes, cooked and forked";
  }, []);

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
        <h2 className="words mt-6 text-5xl leading-none font-extrabold">
          Nothing is published yet
        </h2>
        <p className="mt-4 text-xl leading-snug text-pretty">
          A dish appears here as soon as it is saved in the kitchen app.
        </p>
      </section>
    );
  }

  const filtered = search.trim() !== "" || tag !== "";
  const all = arrange(published);
  const found = findDishes(all, search, tag);
  const wide = wideTiles(found);
  const firstPhoto = found.find((dish) => dish.image);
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
            {count(found.length, "dish", "dishes")}
            {tag && ` tagged ${tag}`}
            {search.trim() && ` with “${search.trim()}”`}
            {found.length > 0 && (
              <button
                className="text-link min-h-11"
                onClick={() => filterCookbook("", "")}
              >
                Show all
              </button>
            )}
          </>
        )}
      </p>
      {found.length === 0 ? (
        <section className="mx-auto max-w-2xl py-14 text-center">
          <h2 className="words text-4xl leading-none font-extrabold sm:text-5xl">
            No dish matches
            {search.trim() && ` “${search.trim()}”`}
            {tag && ` in ${tag}`}
          </h2>
          <p className="mt-4 text-xl leading-snug text-pretty">
            Try a single ingredient, in the language the recipe is written in.
          </p>
          <button
            className="printed-button mt-8 min-h-14 bg-white px-6 text-xl"
            onClick={() => filterCookbook("", "")}
          >
            Show all dishes
          </button>
        </section>
      ) : (
        <div className="bento">
          {found.map((dish) => (
            <Tile
              key={dish._id}
              dish={dish}
              index={all.indexOf(dish)}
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
