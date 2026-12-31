import { cleanItems, ITEM_LENGTH } from "@saucy-fork/backend/planning";
import { useState } from "react";
import { Close } from "../cook/icons";
import { Box } from "./parts";

/** What is there. A tap on an entry corrects it. */
export function ItemList({
  items,
  buy,
  onChange,
  onClear,
}: {
  items: string[];
  /** Not there yet, but planned with. */
  buy: string[];
  /** The label says in a few words what the cook changed. */
  onChange: (
    change: { items?: string[]; buy?: string[] },
    label: string,
  ) => void;
  onClear: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);

  const finish = (item: string, text: string) => {
    setEditing(null);
    if (text.trim() === item) return;
    onChange(
      {
        items: cleanItems(
          items.map((other) => (other === item ? text : other)),
        ),
      },
      text.trim() || `No ${item}`,
    );
  };

  return (
    <Box title="You have" className="p-3">
      <ul className="flex flex-wrap gap-2">
        {items.map((item) => (
          <li
            key={item}
            className="flex max-w-full min-w-0 items-center rounded-xl border-2 border-ink font-bold"
          >
            {editing === item ? (
              <input
                autoFocus
                className="min-h-12 w-56 max-w-full min-w-0 rounded-xl px-3 -outline-offset-3"
                defaultValue={item}
                maxLength={ITEM_LENGTH}
                aria-label={`Correct ${item}`}
                enterKeyHint="done"
                onBlur={(event) => finish(item, event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                  if (event.key === "Escape") setEditing(null);
                }}
              />
            ) : (
              <>
                <button
                  className="min-h-12 min-w-0 pl-3 text-left leading-tight wrap-anywhere"
                  aria-label={`Correct ${item}`}
                  onClick={() => setEditing(item)}
                >
                  {item}
                </button>
                <button
                  className="grid size-12 shrink-0 place-items-center"
                  aria-label={`Remove ${item}`}
                  onClick={() =>
                    onChange(
                      { items: items.filter((other) => other !== item) },
                      `No ${item}`,
                    )
                  }
                >
                  <Close className="size-4" />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {buy.length > 0 && (
        <>
          <h3 className="mt-3 mb-1.5 font-bold">To buy</h3>
          <ul className="flex flex-wrap gap-2">
            {buy.map((item) => (
              <li
                key={item}
                className="flex max-w-full min-w-0 items-center rounded-xl border-2 border-dashed border-ink font-bold"
              >
                <span className="min-w-0 pl-3 leading-tight wrap-anywhere">
                  {item}
                </span>
                <button
                  className="grid size-12 shrink-0 place-items-center"
                  aria-label={`Do not buy ${item}`}
                  onClick={() =>
                    onChange(
                      { buy: buy.filter((other) => other !== item) },
                      `No ${item}`,
                    )
                  }
                >
                  <Close className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-2 flex flex-wrap items-center justify-between gap-x-4 text-lg">
        <span className="text-soft">Tap a word to correct it.</span>
        <button
          className="min-h-12 font-bold underline decoration-2 underline-offset-3"
          onClick={onClear}
        >
          Clear the list
        </button>
      </p>
    </Box>
  );
}
