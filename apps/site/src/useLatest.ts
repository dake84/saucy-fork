import { useState } from "react";

/**
 * The last answer of a query stays while the next one loads, for example in
 * another language. So the page and the focus on it stay where they are.
 */
export function useLatest<T>(value: T | undefined): T | undefined {
  const [latest, setLatest] = useState(value);
  if (value !== undefined && value !== latest) setLatest(value);
  return value === undefined ? latest : value;
}
