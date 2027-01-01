import { useState } from "react";

/**
 * A field that shows what is saved, also when that changes elsewhere, until the
 * cook writes something else into it. What they wrote stays.
 */
export function useFollowing<T>(
  saved: T,
  /** Whether what stands in the field is what got saved. */
  same: (value: T, saved: T) => boolean = Object.is,
): [T, (value: T) => void] {
  const [field, setField] = useState({ value: saved, saved });
  if (field.saved !== saved) {
    const untouched = field.value === field.saved || same(field.value, saved);
    // Adjusting state during the render, so the old text never shows.
    setField({ value: untouched ? saved : field.value, saved });
  }
  return [field.value, (value) => setField({ value, saved })];
}
