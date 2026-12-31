import { useCallback, useEffect, useRef, useState } from "react";

export type Route =
  | { at: "home" }
  /** A suggestion that is not saved yet. */
  | { at: "new"; id: string }
  | { at: "settings" }
  /** Where an idea or a text becomes a new recipe. */
  | { at: "write" }
  /** A recipe on one page. */
  | { at: "read"; recipeId: string }
  /**
   * Cook mode. Null is the sample recipe; `cooked` goes straight to the end.
   * Without a `start` cook mode offers both.
   */
  | {
      at: "cook";
      recipeId: string | null;
      cooked: boolean;
      start?: Start;
      /** The start was tapped just now. Not in the address, so a reload has none. */
      tapped?: boolean;
    };

/** Tapping through the steps with the microphone off, or talking. */
export type Start = "steps" | "talk";

const SAMPLE = "sample";

function readRoute(): Route {
  const query = new URLSearchParams(location.search);
  // Cook mode. The recipe site links to the dish, `?read=<id>`.
  const recipe = query.get("recipe");
  if (recipe) {
    const recipeId = recipe === SAMPLE ? null : recipe;
    const start = query.has("talk")
      ? "talk"
      : query.has("steps")
        ? "steps"
        : undefined;
    return { at: "cook", recipeId, cooked: query.has("cooked"), start };
  }
  const read = query.get("read");
  if (read) return { at: "read", recipeId: read };
  const id = query.get("new");
  if (id) return { at: "new", id };
  if (query.has("write")) return { at: "write" };
  if (query.has("settings")) return { at: "settings" };
  return { at: "home" };
}

function toQuery(route: Route): string {
  switch (route.at) {
    case "home":
      return "";
    case "new":
      return `?new=${encodeURIComponent(route.id)}`;
    case "write":
      return "?write";
    case "settings":
      return "?settings";
    case "read":
      return `?read=${encodeURIComponent(route.recipeId)}`;
    case "cook":
      return `?recipe=${encodeURIComponent(route.recipeId ?? SAMPLE)}${route.cooked ? "&cooked" : ""}${route.start ? `&${route.start}` : ""}`;
  }
}

/** The page lives in the address, so reload and the back button work. */
export function useRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const change = () => setRoute(readRoute());
    window.addEventListener("popstate", change);
    return () => window.removeEventListener("popstate", change);
  }, []);
  // Keyboard and screen reader start at the new title, not where a button was.
  const shown = useRef(route);
  useEffect(() => {
    if (shown.current === route) return;
    shown.current = route;
    const title = document.querySelector("h1");
    if (!title) return;
    title.tabIndex = -1;
    title.style.outline = "none";
    title.focus({ preventScroll: true });
  }, [route]);
  const go = useCallback((next: Route, replace = false) => {
    const url = location.pathname + toQuery(next);
    if (replace) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
    setRoute(next);
    window.scrollTo(0, 0);
  }, []);
  return { route, go };
}
