import { useSyncExternalStore } from "react";
import type { Dish } from "./dishes";

const STORAGE_KEY = "saucy-fork:lang";

const normalize = (code: string) => code.trim().toLowerCase();

function initialLanguage(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return normalize(stored);
  } catch {
    // Private browsing or blocked storage.
  }
  const browser = navigator.language || "en";
  return normalize(browser.split("-")[0] || "en");
}

let current = initialLanguage();
const listeners = new Set<() => void>();

export function setLanguage(code: string) {
  const next = normalize(code);
  if (!next || next === current) return;
  current = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Ignore storage failures.
  }
  for (const listener of listeners) listener();
}

export const useLanguage = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );

/** All distinct BCP-47 language codes present across published dishes. */
export function availableLanguages(dishes: Dish[]): string[] {
  const codes = new Set<string>();
  for (const dish of dishes) {
    for (const code of dish.languages) codes.add(normalize(code));
  }
  return [...codes].sort((a, b) => a.localeCompare(b));
}

/** Picks a language in the same order as `localize` in the backend. */
export function resolveLanguage(
  preferred: string,
  available: string[],
): string {
  if (available.length === 0) return preferred;
  const wanted = normalize(preferred);
  if (available.includes(wanted)) return wanted;
  const primary = wanted.split("-")[0];
  if (available.includes(primary)) return primary;
  if (available.includes("en")) return "en";
  return available[0];
}

/** Native display name for any BCP-47 language code (e.g. "de" -> "Deutsch"). */
export function languageLabel(code: string): string {
  try {
    const display = new Intl.DisplayNames([code], { type: "language" }).of(
      code,
    );
    if (display) return display[0].toUpperCase() + display.slice(1);
  } catch {
    // Fallback for unknown or unsupported codes.
  }
  return code.toUpperCase();
}
