import { api } from "@saucy-fork/backend/api";
import { useQuery } from "convex/react";
import { useEffect, useRef } from "react";
import { useAccount } from "./account";
import { AccountMenu } from "./AccountMenu";
import { AccountPage } from "./AccountPage";
import { CookbookPage } from "./CookbookPage";
import { arrange, topTags, type Dish } from "./dishes";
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
      <span className="max-[22rem]:sr-only">Saucy Fork</span>
    </Link>
  );
}

function KitchenLink() {
  return (
    <a
      href={kitchenUrl}
      className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border-3 border-ink bg-yolk px-2.5 sm:px-3.5 text-lg leading-none font-extrabold hover:bg-ink hover:text-yolk"
    >
      <Pan className="size-5.5" />
      <span className="whitespace-nowrap max-sm:sr-only">Kitchen</span>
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
      className={`relative inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border-3 border-ink bg-white px-2 text-lg leading-none font-extrabold hover:bg-ground has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink sm:px-2.5 ${className}`}
    >
      <Globe className="size-5" />
      <span aria-hidden className="uppercase sm:hidden">
        {value.split("-")[0]}
      </span>
      <span aria-hidden className="max-sm:hidden">
        {languageLabel(value)}
      </span>
      <Down className="size-4 max-sm:hidden" />
      {/* Lies unseen over the label, which is as wide as the chosen language. */}
      <select
        aria-label="Recipe language"
        value={value}
        onChange={(event) => {
          setLanguage(event.target.value);
          saveLanguage(event.target.value);
        }}
        className="absolute inset-0 w-full cursor-pointer text-base text-ink opacity-0"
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
    <search className="relative min-w-0 flex-1">
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5.5 -translate-y-1/2" />
      <input
        className={`field h-12 w-full py-0! pl-11! font-bold ${search ? "pr-12!" : "pr-3!"}`}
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
          className="absolute top-0 right-0 grid size-12 place-items-center rounded-xl"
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
}: {
  dishes: Dish[];
  search: string;
  tag: string;
}) {
  const top = topTags(dishes, 5);
  // A tag from a recipe page may not be among the most used ones.
  const shown = tag && !top.includes(tag) ? [tag, ...top.slice(0, 4)] : top;
  // "All" is there before the dishes are, so the bar keeps its height.
  return (
    <div
      role="group"
      aria-label="Filter by tag"
      className="-mx-5 flex gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"
    >
      {["", ...shown].map((name) => (
        <button
          key={name}
          aria-pressed={name === tag}
          className={`min-h-11 shrink-0 rounded-lg px-3.5 text-lg font-bold ${
            name === tag
              ? // Forced colors drop the background, so a frame marks it too.
                "bg-chilli text-white forced-colors:border-3 forced-colors:px-[0.6875rem]"
              : "bg-ground text-soft hover:bg-rule hover:text-ink"
          }`}
          onClick={() => filterCookbook(search, name)}
        >
          {name || "All"}
        </button>
      ))}
    </div>
  );
}

const bar = "no-print z-30 border-b-3 border-ink bg-white";
const inner = "mx-auto max-w-[90rem] px-5 md:px-8 lg:px-12";
/** As wide as the recipe below it. */
const narrow = "mx-auto max-w-[76rem] px-5 md:px-8 lg:px-12";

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
  return (
    <header className={`${bar} sticky -top-16 min-[88rem]:top-0`}>
      <div
        className={`${inner} flex flex-wrap items-center gap-x-5 pb-2.5 min-[88rem]:flex-nowrap min-[88rem]:py-3`}
      >
        <div className="flex h-16 w-full items-center gap-2.5 sm:gap-3 min-[88rem]:contents">
          <h1 className="contents">
            <Brand />
          </h1>
          <div className="ml-auto flex items-center gap-2 sm:gap-3 min-[88rem]:order-last">
            <LanguageSelect
              languages={languages}
              value={language}
              className="max-sm:hidden"
            />
            <KitchenLink />
            <AccountMenu />
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-x-5 gap-y-1.5 md:flex-row md:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-2 md:max-w-md">
            <SearchField search={search} tag={tag} />
            <LanguageSelect
              languages={languages}
              value={language}
              className="h-12 sm:hidden"
            />
          </div>
          <Tags dishes={dishes} search={search} tag={tag} />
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
    <header className={`${bar} sticky top-0`}>
      <div className={`${narrow} flex h-17 items-center gap-3 sm:gap-5`}>
        <div className="max-sm:hidden">
          <Brand />
        </div>
        <Link
          to="/"
          className="flex min-h-11 items-center gap-2 text-lg font-bold whitespace-nowrap hover:underline hover:decoration-2 hover:underline-offset-4"
        >
          <Back className="size-5.5" />
          <span className="max-[22rem]:sr-only">All dishes</span>
        </Link>
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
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
        className={`${width} grid items-center gap-x-10 gap-y-6 py-12 sm:grid-cols-[auto_1fr] md:py-16`}
      >
        <img
          src={chef}
          alt=""
          width={176}
          height={176}
          loading="lazy"
          className="size-32 md:size-44"
        />
        <div>
          <p className="text-4xl leading-none font-extrabold md:text-6xl">
            Recipes, cooked and&nbsp;forked.
          </p>
          <p className="mt-4 max-w-[60ch] text-xl leading-snug text-pretty">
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
    <div className="flex min-h-dvh flex-col">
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
