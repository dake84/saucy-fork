import { useEffect, useRef } from "react";
import { Right } from "../cook/icons";

type Step = { id: string; label: string };

/**
 * How the cook got here, one step per message. A tap goes back; what came
 * after it stays under "Also tried".
 */
export function Path({
  steps,
  others,
  onChilli = false,
  onGo,
}: {
  steps: Step[];
  others: Step[];
  onChilli?: boolean;
  onGo: (id: string) => void;
}) {
  const line = useRef<HTMLOListElement>(null);
  const last = steps[steps.length - 1].id;
  // On a long way the end counts.
  useEffect(() => {
    line.current?.scrollTo({ left: line.current.scrollWidth });
  }, [last]);
  if (steps.length < 2 && others.length === 0) return null;

  const chip = `block min-h-12 max-w-56 truncate rounded-xl border-2 px-3 text-lg font-bold ${
    onChilli ? "border-white" : "border-ink"
  }`;
  const quiet = onChilli ? "text-white" : "bg-white";
  const row =
    "-mx-4 flex items-center gap-1 overflow-x-auto px-4 py-1 [scrollbar-width:none]";
  return (
    <nav aria-label="Your way here">
      <ol ref={line} className={row}>
        {steps.map(({ id, label }, index) => (
          <li key={id} className="flex shrink-0 items-center gap-1">
            {index > 0 && <Right className="size-5" />}
            {id === last ? (
              <span
                aria-current="step"
                className={`${chip} content-center ${onChilli ? "bg-white text-ink" : "bg-ink text-white"}`}
              >
                {label}
              </span>
            ) : (
              <button className={`${chip} ${quiet}`} onClick={() => onGo(id)}>
                {label}
              </button>
            )}
          </li>
        ))}
      </ol>
      {others.length > 0 && (
        <div className={`${row} gap-2`}>
          <span className="shrink-0 text-lg font-bold">Also tried:</span>
          {others.map(({ id, label }) => (
            <button
              key={id}
              className={`${chip} shrink-0 border-dashed ${quiet}`}
              onClick={() => onGo(id)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </nav>
  );
}
