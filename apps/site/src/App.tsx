import { api } from "@saucy-fork/backend/api";
import { useQuery } from "convex/react";
import { useEffect, useRef } from "react";
import { useAccount } from "./account";
import { AccountMenu } from "./AccountMenu";
import { AccountPage } from "./AccountPage";
import { CookbookPage } from "./CookbookPage";
import { arrange, tagLabels, topTags, type Dish } from "./dishes";
import { Back, Close, Down, Globe, Pan, Search } from "./icons";
import { kitchenUrl } from "./kitchen";
import {
  availableLanguages,
  languageLabel,
  resolveLanguage,
  setLanguage,
  useLanguage,
} from "./language";
import { Link } from "./Link";
import { RecipePage } from "./RecipePage";
import { filterCookbook, redirect, useRoute } from "./router";
import { useLatest } from "./useLatest";

const chef = `${import.meta.env.BASE_URL}sous-chef-hero.webp`;

function Brand() {
  return (
    <Link
      to="/"
      className="flex shrink-0 items-center gap-2.5 text-2xl leading-none font-extrabold tracking-[-0.02em] whitespace-nowrap uppercase sm:text-[1.625rem]"
    >
      <img src={chef} alt="" width={44} height={44} className="size-11" />
      <span className="@max-[22rem]/page:sr-only">Saucy Fork</span>
    </Link>
  );
}

function KitchenLink() {
  return (
    <a
      href={kitchenUrl}
      className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border-3 border-ink bg-yolk px-2.5 @min-[40rem]/page:px-3.5 text-lg leading-none font-extrabold hover:bg-ink hover:text-yolk"
    >
      <Pan className="size-5.5" />
      <span className="whitespace-nowrap @max-[40rem]/page:sr-only">
        Kitchen
      </span>
    </a>
  );
}

function LanguageSelect({
  languages,
  value,
  className = "",
}: {
  languages: string[];
  value: string;
  className?: string;
}) {
  const { saveLanguage } = useAccount();
  if (languages.length < 2) return null;
  return (
    <label
      className={`relative inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border-3 border-ink bg-white px-2 text-lg leading-none font-extrabold hover:bg-ground has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink @min-[40rem]/page:px-2.5 ${className}`}
    >
      <Globe className="size-5" />
      <span aria-hidden className="uppercase @min-[40rem]/page:hidden">
        {value.split("-")[0]}
      </span>
      <span aria-hidden className="@max-[40rem]/page:hidden">
        {languageLabel(value)}
      </span>
      <Down className="size-4 @max-[40rem]/page:hidden" />
      {/* Lies unseen over the label and its frame, so all of it opens the list. */}
      <select
        aria-label="Recipe language"
        value={value}
        onChange={(event) => {
          setLanguage(event.target.value);
          saveLanguage(event.target.value);
        }}
        className="absolute -top-[3px] -left-[3px] h-[calc(100%+6px)] w-[calc(100%+6px)] cursor-pointer text-base text-ink opacity-0"
      >
        {languages.map((code) => (
          <option key={code} value={code}>
            {languageLabel(code)}
          </option>
        ))}
      </select>
    </label>
  );
}

function SearchField({ search, tag }: { search: string; tag: string }) {
  return (
    <search className="relative min-w-[min(12rem,100%)] flex-1">
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5.5 -translate-y-1/2" />
      <input
        className={`field h-12 w-full py-0! short:h-11 pl-11! font-bold ${search ? "pr-12!" : "pr-3!"}`}
        // Not type="search": its clear button cannot be styled everywhere.
        type="text"
        enterKeyHint="search"
        autoComplete="off"
        maxLength={80}
        aria-label="Search dishes or ingredients"
        placeholder="Dish or ingredient"
        value={search}
        onChange={(event) => filterCookbook(event.target.value, tag)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
      {search && (
        <button
          className="absolute top-0 right-0 grid size-12 place-items-center rounded-xl short:size-11"
          aria-label="Clear the search"
          onClick={() => filterCookbook("", tag)}
        >
          <Close className="size-5" />
        </button>
      )}
    </search>
  );
}

function Tags({
  dishes,
  search,
  tag,
  onPaper = false,
}: {
  dishes: Dish[];
  search: string;
  tag: string;
  /** Below the bar, on the ground color, instead of inside it. */
  onPaper?: boolean;
}) {
  const top = topTags(dishes, 5);
  const labels = tagLabels(dishes);
  // A tag from a recipe page may not be among the most used ones.
  const shown = tag && !top.includes(tag) ? [tag, ...top.slice(0, 4)] : top;
  // "All" is there before the dishes are, so the bar keeps its height.
  return (
    <div
      role="group"
      aria-label="Filter by tag"
      // A row that scrolls clips what reaches out of it: the padding holds the
      // focus ring (3px wide, 3px off the tag).
      className={`flex gap-2 ${onPaper ? "-mx-gutter -my-0.5 scroll-px-gutter overflow-x-auto px-gutter py-1.5 [scrollbar-width:none]" : "flex-wrap py-1"}`}
    >
      {["", ...shown].map((name) => (
        <button
          key={name}
          aria-pressed={name === tag}
          className={`min-h-11 shrink-0 rounded-lg px-3.5 text-lg font-bold ${
            name === tag
              ? // Forced colors drop the background, so a frame marks it too.
                "bg-chilli text-white forced-colors:border-3 forced-colors:px-[0.6875rem]"
              : `${onPaper ? "bg-white" : "bg-ground"} text-soft hover:bg-rule hover:text-ink`
          }`}
          onClick={() => filterCookbook(search, name)}
          // Focus alone leaves a tag that is half outside the row where it is.
          // Not for a press: the tag would move away under the finger.
          onFocus={({ currentTarget }) => {
            if (currentTarget.matches(":focus-visible")) {
              currentTarget.scrollIntoView({
                block: "nearest",
                inline: "nearest",
              });
            }
          }}
        >
          <span lang={(labels.get(name) ?? name) === name ? undefined : "de"}>
            {name ? (labels.get(name) ?? name) : "All"}
          </span>
        </button>
      ))}
    </div>
  );
}

const bar = "no-print z-30 border-b-3 border-ink bg-white";
const inner = "mx-auto w-full max-w-[90rem] px-gutter md:px-8 lg:px-12";
/** As wide as the recipe below it. */
const narrow = "mx-auto w-full max-w-[76rem] px-gutter md:px-8 lg:px-12";

function CookbookBar({
  dishes,
  search,
  tag,
  languages,
  language,
}: {
  dishes: Dish[];
  search: string;
  tag: string;
  languages: string[];
  language: string;
}) {
  // Where the bar has two rows, only the one with the search stays in view.
  // Where large text leaves no room for it, the whole bar scrolls away.
  return (
    <header
      className={`${bar} -top-[3.625rem] @min-[18rem]/page:sticky @min-[88rem]/page:top-0`}
    >
      <div
        className={`${inner} flex flex-wrap items-center gap-x-5 pb-2.5 short:pb-1.5 @min-[88rem]/page:flex-nowrap @min-[88rem]/page:py-3`}
      >
        <div className="flex min-h-16 w-full flex-wrap items-center gap-2.5 @min-[40rem]/page:gap-3 @min-[88rem]/page:contents">
          <h1 className="contents">
            <Brand />
          </h1>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2 @min-[40rem]/page:gap-3 @min-[88rem]/page:order-last">
            <LanguageSelect
              languages={languages}
              value={language}
              className="@max-[40rem]/page:hidden"
            />
            <KitchenLink />
            <AccountMenu />
          </div>
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-x-5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 @min-[48rem]/page:max-w-md">
            <SearchField search={search} tag={tag} />
            <LanguageSelect
              languages={languages}
              value={language}
              className="h-12 short:h-11 @min-[40rem]/page:hidden"
            />
          </div>
          <div className="min-w-0 @max-[48rem]/page:hidden">
            <Tags dishes={dishes} search={search} tag={tag} />
          </div>
        </div>
      </div>
    </header>
  );
}

function RecipeBar({
  languages,
  language,
}: {
  languages: string[];
  language: string;
}) {
  return (
    <header className={`${bar} top-0 @min-[18rem]/page:sticky`}>
      <div
        className={`${narrow} flex min-h-17 flex-wrap items-center gap-3 py-1.5 short:min-h-14 @min-[40rem]/page:gap-5`}
      >
        <div className="@max-[48rem]/page:hidden">
          <Brand />
        </div>
        <Link
          to="/"
          className="flex min-h-11 min-w-11 items-center gap-2 text-lg font-bold whitespace-nowrap hover:underline hover:decoration-2 hover:underline-offset-4 @max-[22rem]/page:justify-center"
        >
          <Back className="size-5.5" />
          <span className="@max-[22rem]/page:sr-only">All dishes</span>
        </Link>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2 @min-[40rem]/page:gap-3">
          <LanguageSelect languages={languages} value={language} />
          <KitchenLink />
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}

function Footer({ width }: { width: string }) {
  return (
    <footer className="on-chilli no-print mt-auto bg-chilli text-white">
      <div
        className={`${width} grid grid-cols-[minmax(0,1fr)] items-center gap-x-10 gap-y-6 py-12 md:py-16 @min-[40rem]/page:grid-cols-[auto_minmax(0,1fr)]`}
      >
        <img
          src={chef}
          alt=""
          width={176}
          height={176}
          loading="lazy"
          className="h-auto w-32 max-w-full md:w-44"
        />
        <div>
          <p className="words text-4xl leading-none font-extrabold md:text-6xl">
            Recipes, cooked and&nbsp;forked.
          </p>
          <p className="words mt-4 max-w-[60ch] text-xl leading-snug text-pretty">
            Cooked with changes in the Saucy Fork kitchen app, a dish comes back
            as a fork of the original.{" "}
            <a href={kitchenUrl} className="text-link">
              Open the kitchen
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}

function Missing() {
  useEffect(() => {
    document.title = "Page not found · Saucy Fork";
  }, []);
  return (
    <section className="mx-auto max-w-2xl px-5 py-20 text-center">
      <h1
        data-page-start
        tabIndex={-1}
        className="text-5xl leading-none font-extrabold"
      >
        There is no page here
      </h1>
      <p className="mt-4 text-xl leading-snug">
        The address may be mistyped or cut off.
      </p>
      <Link
        to="/"
        className="printed-button mt-8 min-h-14 bg-ink px-6 text-xl text-white"
      >
        See all dishes
      </Link>
    </section>
  );
}

/** Waits for the sign-in to complete, then the provider moves on. */
function SigningIn() {
  const { status } = useAccount();
  useEffect(() => {
    // Cancelled or failed. A successful sign-in has already left this page.
    if (status === "signed-out") redirect("/");
  }, [status]);
  return (
    <p role="status" className="py-24 text-center text-2xl font-bold">
      Signing you in
    </p>
  );
}

/**
 * WorkOS's Initiate login URI: invitations and password resets start here.
 * AuthKit carries their details through the sign-in by itself.
 */
function StartSignIn() {
  const { available, status, signIn } = useAccount();
  const started = useRef(false);
  useEffect(() => {
    if (!available || status === "signed-in") redirect("/");
    else if (status === "signed-out" && !started.current) {
      started.current = true;
      signIn();
    }
  }, [available, status, signIn]);
  return (
    <p role="status" className="py-24 text-center text-2xl font-bold">
      Taking you to sign in
    </p>
  );
}

export default function App() {
  const { page, opened } = useRoute();
  const preferredLanguage = useLanguage();
  // Loaded on every page, so that the way back to the cookbook is instant.
  const published = useLatest(
    useQuery(api.site.cookbook, { lang: preferredLanguage }),
  );
  const languages = availableLanguages(published ?? []);
  const activeLanguage = resolveLanguage(preferredLanguage, languages);

  return (
    <div className="@container/page flex min-h-dvh flex-col">
      {page.name === "cookbook" ? (
        <CookbookBar
          dishes={published ?? []}
          search={page.search}
          tag={page.tag}
          languages={languages}
          language={activeLanguage}
        />
      ) : (
        <RecipeBar languages={languages} language={activeLanguage} />
      )}
      {/* Keeps the footer out of sight while a page loads. */}
      <main className="min-h-dvh flex-1">
        {page.name === "cookbook" && (
          <div
            className={`${inner} pt-6 pb-16 outline-none md:pt-7`}
            data-page-start
            tabIndex={-1}
          >
            <div className="-mt-2 mb-4 @min-[48rem]/page:hidden">
              <Tags
                dishes={published ?? []}
                search={page.search}
                tag={page.tag}
                onPaper
              />
            </div>
            <CookbookPage
              dishes={published}
              search={page.search}
              tag={page.tag}
              opened={opened}
            />
          </div>
        )}
        {page.name === "recipe" && (
          <RecipePage
            key={page.recipeId}
            recipeId={page.recipeId}
            allForks={page.allForks}
            dishes={published && arrange(published)}
            language={activeLanguage}
          />
        )}
        {page.name === "account" && (
          <AccountPage languages={languages} language={activeLanguage} />
        )}
        {page.name === "callback" && <SigningIn />}
        {page.name === "login" && <StartSignIn />}
        {page.name === "missing" && <Missing />}
      </main>
      <Footer width={page.name === "cookbook" ? inner : narrow} />
    </div>
  );
}
