export type Piece =
  { type: "same"; text: string } | { type: "change"; old: string; new: string };

const letters = (word: string) => word.replace(/[^\p{L}\p{N}]/gu, "");

/** Compares two texts word by word. Only punctuation differing is no change. */
export function diffWords(before: string, after: string): Piece[] {
  const a = before.split(/\s+/).filter(Boolean);
  const b = after.split(/\s+/).filter(Boolean);
  const same = (i: number, j: number) =>
    a[i] === b[j] || (letters(a[i]) !== "" && letters(a[i]) === letters(b[j]));

  // longest[i][j]: length of the longest common part of a from i and b from j.
  const longest = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      longest[i][j] = same(i, j)
        ? longest[i + 1][j + 1] + 1
        : Math.max(longest[i + 1][j], longest[i][j + 1]);
    }
  }

  const pieces: Piece[] = [];
  let kept: string[] = [];
  let removed: string[] = [];
  let added: string[] = [];
  const closeSame = () => {
    if (kept.length) pieces.push({ type: "same", text: kept.join(" ") });
    kept = [];
  };
  const closeChange = () => {
    if (removed.length || added.length) {
      pieces.push({
        type: "change",
        old: removed.join(" "),
        new: added.join(" "),
      });
    }
    removed = [];
    added = [];
  };

  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(i, j)) {
      closeChange();
      kept.push(b[j]);
      i++;
      j++;
    } else {
      closeSame();
      if (
        j >= b.length ||
        (i < a.length && longest[i + 1][j] >= longest[i][j + 1])
      ) {
        removed.push(a[i++]);
      } else {
        added.push(b[j++]);
      }
    }
  }
  closeSame();
  closeChange();
  return pieces;
}
