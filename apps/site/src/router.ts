import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

type Page =
  | { name: "cookbook"; search: string; tag: string }
  | { name: "recipe"; recipeId: string; allForks: boolean }
  /** Where WorkOS sends visitors back to after signing in. */
  | { name: "callback" }
  /** Where WorkOS starts sign-ins that begin outside the site. */
  | { name: "login" }
  | { name: "account" }
  | { name: "missing" };

type Route = {
  page: Page;
  /** The dish whose photo and title move between the pages. */
  opened: string | null;
};

const base = import.meta.env.BASE_URL.replace(/\/$/, "");
export const callbackUrl = `${location.origin}${base}/callback`;

export const recipePath = (recipeId: string) => `/recipe/${recipeId}`;
/** Opens the recipe at its forks, with all of them listed. */
export const forksPath = (recipeId: string) => `${recipePath(recipeId)}?forks`;
export const tagPath = (tag: string) => `/?tag=${encodeURIComponent(tag)}`;
export const href = (path: string) => base + path;

/** The current path as `navigate` takes it. */
export const currentPath = () =>
  location.pathname.slice(base.length) + location.search;

function readPage(): Page {
  const path = location.pathname.slice(base.length).replace(/\/+$/, "");
  if (path === "") {
    const params = new URLSearchParams(location.search);
    return {
      name: "cookbook",
      search: params.get("q") ?? "",
      tag: params.get("tag") ?? "",
    };
  }
  const recipeId = /^\/recipe\/(\w+)$/.exec(path)?.[1];
  if (recipeId) {
    const allForks = new URLSearchParams(location.search).has("forks");
    return { name: "recipe", recipeId, allForks };
  }
  if (path === "/callback") return { name: "callback" };
  if (path === "/login") return { name: "login" };
  if (path === "/account") return { name: "account" };
  return { name: "missing" };
}

let route: Route = { page: readPage(), opened: null };
const listeners = new Set<() => void>();
const setRoute = (next: Route) => {
  route = next;
  for (const listener of listeners) listener();
};

export const useRoute = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => route,
  );

// Pages render after the browser would restore the position, so we do it.
history.scrollRestoration = "manual";
const positions = new Map<string, number>();
const entryKey = () =>
  (history.state as { key?: string } | null)?.key ?? "first";
let shownEntry = entryKey();
/** The link that led away from each history entry, to focus on the way back. */
const followed = new Map<string, string>();
addEventListener("scroll", () => positions.set(shownEntry, scrollY), {
  passive: true,
});

function show(next: Route, animate: boolean) {
  const render = () => {
    shownEntry = entryKey();
    flushSync(() => setRoute(next));
    const position = positions.get(shownEntry);
    const forks =
      next.page.name === "recipe" && next.page.allForks
        ? document.getElementById("forks")
        : null;
    if (forks && position === undefined) forks.scrollIntoView();
    else scrollTo({ top: position ?? 0, behavior: "instant" });
    // Back on a page, the reader goes on from the link they left it by. A new
    // page is announced to screen readers and Tab begins at its start.
    const left = followed.get(shownEntry);
    const link = left
      ? document.querySelector<HTMLElement>(
          `main a[href="${CSS.escape(left)}"]`,
        )
      : null;
    (link ?? document.querySelector<HTMLElement>("[data-page-start]"))?.focus({
      preventScroll: true,
    });
  };
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (animate && !calm && "startViewTransition" in document) {
    // Rejects when the reader moves on before it has started.
    document.startViewTransition(render).ready.catch(() => {});
  } else render();
}

export function navigate(path: string, opens: string | null = null) {
  // The tile needs its transition name before the old page is captured.
  flushSync(() => setRoute({ ...route, opened: opens }));
  const key = crypto.getRandomValues(new Uint32Array(1))[0].toString();
  followed.set(shownEntry, href(path));
  history.pushState({ key }, "", href(path));
  show({ page: readPage(), opened: opens }, true);
}

/** Moves on from an address that the reader should not come back to. */
export function redirect(path: string) {
  history.replaceState(history.state, "", href(path));
  setRoute({ page: readPage(), opened: null });
}

/** Changes the filter in place, without a step in the history. */
export function filterCookbook(search: string, tag: string) {
  const params = new URLSearchParams();
  if (search) params.set("q", search);
  if (tag) params.set("tag", tag);
  const query = params.toString();
  history.replaceState(history.state, "", href(query ? `/?${query}` : "/"));
  setRoute({ ...route, page: { name: "cookbook", search, tag } });
}

addEventListener("popstate", (event) => {
  // A jump to a section of the same page. The browser scrolls there itself.
  const page = readPage();
  if (JSON.stringify(page) === JSON.stringify(route.page)) return;
  show({ ...route, page }, !event.hasUAVisualTransition);
});
