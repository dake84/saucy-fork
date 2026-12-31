import type { Step } from "@saucy-fork/backend/cooking";
import type { MarkedText } from "../cook/changes";
import { diffWords } from "../cook/diff";

export type PrintedStep =
  | {
      kind: "step";
      index: number;
      step: Step;
      pieces: MarkedText[];
      /** Has no counterpart in the first print. */
      added: boolean;
      /** The timer as first printed, when it is no longer true. */
      timerWas: string | null;
    }
  | { kind: "removed"; text: string };

export const timerText = (timer: Step["timer"]) =>
  timer ? `${timer.label}, ${timer.minutes}\u00a0min` : "";

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** How much of two texts is the same, from 0 to 1. */
function similarity(a: string, b: string): number {
  const kept = diffWords(a, b)
    .filter((piece) => piece.type === "same")
    .reduce((sum, piece) => sum + countWords(piece.text), 0);
  return (2 * kept) / Math.max(1, countWords(a) + countWords(b));
}

// Below this, stickers on single words would be harder to read than a new print.
const RELATED = 0.45;

/**
 * Lines up the steps of a changed recipe with the first print, so a step can
 * carry stickers even when others were added before it or taken out.
 */
export function printSteps(first: Step[], now: Step[]): PrintedStep[] {
  const scores = first.map((a) =>
    now.map((b) => {
      const score = similarity(a.text, b.text);
      return score >= RELATED ? score : 0;
    }),
  );
  // best[i][j]: the most that the steps from i and from j have in common.
  const best = Array.from({ length: first.length + 1 }, () =>
    new Array<number>(now.length + 1).fill(0),
  );
  for (let i = first.length - 1; i >= 0; i--) {
    for (let j = now.length - 1; j >= 0; j--) {
      const paired = scores[i][j] ? scores[i][j] + best[i + 1][j + 1] : 0;
      best[i][j] = Math.max(paired, best[i + 1][j], best[i][j + 1]);
    }
  }

  const printed: PrintedStep[] = [];
  let i = 0;
  let j = 0;
  while (i < first.length || j < now.length) {
    const score = scores[i]?.[j] ?? 0;
    if (score && best[i][j] === score + best[i + 1][j + 1]) {
      const was = timerText(first[i].timer);
      printed.push({
        kind: "step",
        index: j,
        step: now[j],
        pieces: diffWords(first[i].text, now[j].text).map((piece) =>
          piece.type === "same"
            ? { text: piece.text, struck: "", mark: "printed" }
            : { text: piece.new, struck: piece.old, mark: "applied" },
        ),
        added: false,
        timerWas: was === timerText(now[j].timer) ? null : was,
      });
      i++;
      j++;
    } else if (i < first.length && best[i][j] === best[i + 1][j]) {
      printed.push({ kind: "removed", text: first[i++].text });
    } else {
      const step = now[j];
      printed.push({
        kind: "step",
        index: j++,
        step,
        pieces: [{ text: step.text, struck: "", mark: "printed" }],
        added: true,
        timerWas: null,
      });
    }
  }
  return printed;
}
