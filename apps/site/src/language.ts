/** The one language of the site, for its own words and for the recipes. */
import { useSyncExternalStore } from "react";
import { messages } from "./messages";

export const LANGUAGES = ["de", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

/** Each under its own name, so that everybody finds theirs. */
export const languageNames: Record<Language, string> = {
  de: "Deutsch",
  en: "English",
};

const STORAGE_KEY = "saucy-fork:lang";

/** German for any kind of German, English for everything else. */
export const toLanguage = (code: string): Language =>
  code.trim().toLowerCase().split("-")[0] === "de" ? "de" : "en";

function initialLanguage(): Language {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return toLanguage(stored);
  } catch {
    // Private browsing or blocked storage.
  }
  return toLanguage(navigator.language || "en");
}

/** Says what the document itself is written in. */
function describeDocument(language: Language) {
  document.documentElement.lang = language;
  document
    .querySelector('meta[name="description"]')
    ?.setAttribute("content", messages[language].tagline);
}

/** Set while a choice was made where it could not be saved to the account. */
const UNSAVED_KEY = "saucy-fork:lang-unsaved";

export function markUnsaved(unsaved: boolean) {
  try {
    if (unsaved) localStorage.setItem(UNSAVED_KEY, "1");
    else localStorage.removeItem(UNSAVED_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function hasUnsavedChoice() {
  try {
    return localStorage.getItem(UNSAVED_KEY) !== null;
  } catch {
    return false;
  }
}

let current = initialLanguage();
describeDocument(current);
const listeners = new Set<() => void>();

export function setLanguage(next: Language) {
  if (next === current) return;
  current = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Ignore storage failures.
  }
  describeDocument(next);
  for (const listener of listeners) listener();
}

export const currentLanguage = () => current;

export const useLanguage = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );

/** The site's own words in the chosen language. */
export const useText = () => messages[useLanguage()];
