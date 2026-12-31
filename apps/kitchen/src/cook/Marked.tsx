import type { AmountCell, MarkedText } from "./changes";

const sticker = (mark: string, text: string, pressing: boolean) =>
  [
    "sticker",
    text.length > 20 && "sticker-long",
    mark === "proposed" && "sticker-proposed",
    mark === "applied" && pressing && "sticker-applied",
  ]
    .filter(Boolean)
    .join(" ");

/** A step text with its stickers. `pressing` plays the moment they stick. */
export function StepText({
  pieces,
  pressing,
}: {
  pieces: MarkedText[];
  pressing: boolean;
}) {
  return pieces.map(({ text, struck, mark }, index) => (
    <span key={index}>
      {mark === "printed" ? (
        text
      ) : (
        <>
          {struck && <del className="struck">{struck}</del>}
          {struck && text && " "}
          {text && <ins className={sticker(mark, text, pressing)}>{text}</ins>}
        </>
      )}{" "}
    </span>
  ));
}

function Cell({ cell, pressing }: { cell: AmountCell; pressing: boolean }) {
  const { name, amount, struck, added, removed, mark } = cell;
  if (added) {
    return (
      <ins
        className={`${sticker(mark, "", pressing)} -mx-1.5 max-w-[calc(100%+0.75rem)] px-2.5! py-1! whitespace-normal!`}
      >
        <span className="block text-xl leading-tight font-bold">+ {name}</span>
        <span className="block text-3xl leading-tight font-extrabold">
          {amount}
        </span>
      </ins>
    );
  }
  return (
    <>
      <span
        className={`block text-xl leading-tight font-bold ${removed ? "struck" : ""}`}
      >
        {name}
      </span>
      <span className="block text-3xl leading-tight font-extrabold">
        {struck && <del className="struck text-2xl font-bold">{struck}</del>}{" "}
        {mark === "printed"
          ? amount
          : amount && (
              <ins className={sticker(mark, "", pressing)}>{amount}</ins>
            )}
        {removed && mark === "proposed" && (
          <span className="sticker sticker-proposed text-xl font-bold">
            take out
          </span>
        )}
      </span>
    </>
  );
}

/** Ruled amounts under a black tab. */
export function Amounts({
  title,
  cells,
  tight = false,
  pressing = false,
}: {
  title: string;
  cells: AmountCell[];
  /** Leaves out the tab on a small phone. */
  tight?: boolean;
  pressing?: boolean;
}) {
  if (cells.length === 0) return null;
  return (
    <section>
      <h2 className={`tab text-xl font-bold ${tight ? "low:sr-only" : ""}`}>
        {title}
      </h2>
      <ul
        className={`-mt-px grid grid-cols-2 overflow-hidden rounded-xl ${tight ? "rounded-tl-none low:rounded-tl-xl" : "rounded-tl-none"} border-3 border-ink bg-white`}
      >
        {cells.map((cell, index) => (
          <li
            key={cell.name}
            className={`-mt-0.5 -ml-0.5 min-w-0 border-t-2 border-l-2 border-ink px-3.5 py-2.5 wrap-anywhere hyphens-auto ${
              index === cells.length - 1 && index % 2 === 0 ? "col-span-2" : ""
            }`}
          >
            <Cell cell={cell} pressing={pressing} />
          </li>
        ))}
      </ul>
    </section>
  );
}
