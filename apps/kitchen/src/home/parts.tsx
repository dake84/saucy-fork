import type { Dish, Match } from "@saucy-fork/backend/planning";
import type { ReactNode } from "react";
import { Minus, Plus } from "../cook/icons";
import { DishPhoto } from "./DishPhoto";
import type { Photo } from "./usePhotos";

/** A white box under a black tab. Rows inside are ruled. */
export function Box({
  title,
  children,
  className = "",
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section>
      <h2 className="tab text-2xl font-bold">{title}</h2>
      <div
        className={`-mt-px overflow-hidden rounded-xl rounded-tl-none border-3 border-ink bg-white text-xl leading-snug ${className}`}
      >
        {children}
      </div>
    </section>
  );
}

export function Rows({ children }: { children: ReactNode }) {
  return <ul className="divide-y-2 divide-ink">{children}</ul>;
}

export function Row({
  title,
  onClick,
  media,
  children,
}: {
  title: string;
  onClick: () => void;
  /** Stands to the right of the words. */
  media?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li>
      <button
        className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left -outline-offset-6 hover:bg-ground active:bg-ground"
        onClick={onClick}
      >
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="text-2xl leading-tight font-bold wrap-anywhere">
            {title}
          </span>
          {children}
        </span>
        {media}
      </button>
    </li>
  );
}

const day = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function DishRow({
  dish,
  match,
  photo,
  onClick,
}: {
  dish: Dish;
  match?: Match;
  photo: Photo | undefined;
  onClick: () => void;
}) {
  return (
    <Row
      title={dish.title}
      onClick={onClick}
      media={
        <DishPhoto
          small
          photo={photo}
          alt="Photo of the dish"
          sizes="7rem"
          className="size-24 shrink-0 sm:size-28"
        />
      }
    >
      {match ? (
        <span className="line-clamp-3">
          <b className="font-bold">You have:</b> {match.have.join(", ")}
        </span>
      ) : (
        dish.cookedAt !== null && (
          <span className="text-lg text-soft">
            Cooked {day.format(dish.cookedAt)}
          </span>
        )
      )}
      {match && match.missing.length > 0 && (
        <span className="line-clamp-2">
          <b className="font-bold">Missing:</b> {match.missing.join(", ")}
        </span>
      )}
      {dish.notes.length > 0 && (
        <span className="line-clamp-3 wrap-anywhere">
          <b className="font-bold">Your note:</b> {dish.notes.join(" · ")}
        </span>
      )}
    </Row>
  );
}

/** What is being worked on, in words and dots. */
export function Waiting({
  children,
  onCancel,
}: {
  children: string;
  onCancel: () => void;
}) {
  return (
    <div className="flex items-center gap-3 text-xl leading-snug font-bold">
      <span className="waiting flex shrink-0 gap-1.5" aria-hidden="true">
        <i className="size-3 rounded-full bg-ink" />
        <i className="size-3 rounded-full bg-ink" />
        <i className="size-3 rounded-full bg-ink" />
      </span>
      <p role="status" className="flex-1">
        {children}
      </p>
      <button
        type="button"
        className="min-h-12 px-2 underline decoration-2 underline-offset-3"
        onClick={onCancel}
      >
        Cancel
      </button>
    </div>
  );
}

/** Two choices next to each other. The chosen one is printed black. */
export function Switch<Value extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Value;
  options: readonly (readonly [Value, string])[];
  onChange: (value: Value) => void;
}) {
  return (
    <fieldset className="flex shrink-0 overflow-hidden rounded-xl border-3 border-ink bg-ink">
      <legend className="sr-only">{label}</legend>
      {options.map(([option, name]) => (
        <label
          key={option}
          className="flex min-h-12 cursor-pointer items-center bg-white px-2 text-lg font-bold text-ink has-checked:bg-ink has-checked:text-white has-focus-visible:underline has-focus-visible:decoration-3 has-focus-visible:underline-offset-4"
        >
          <input
            type="radio"
            className="sr-only"
            name={label}
            checked={option === value}
            onChange={() => onChange(option)}
          />
          {name}
        </label>
      ))}
    </fieldset>
  );
}

/** A number with a button on each side. */
export function Stepper({
  label,
  unit = "",
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  unit?: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const button =
    "grid w-12 place-items-center -outline-offset-6 disabled:text-soft/50";
  return (
    <div
      role="group"
      aria-label={label}
      className="flex min-h-12 shrink-0 overflow-hidden rounded-xl border-3 border-ink bg-white text-lg font-bold text-ink [&_:focus-visible]:outline-ink"
    >
      <button
        type="button"
        className={button}
        aria-label={`Fewer: ${label}`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus className="size-5" />
      </button>
      <output className="grid min-w-8 place-items-center">
        {`${value} ${unit}`.trim()}
      </output>
      <button
        type="button"
        className={button}
        aria-label={`More: ${label}`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus className="size-5" />
      </button>
    </div>
  );
}

export function StepNumber({ children }: { children: ReactNode }) {
  return (
    <b className="grid h-8 min-w-8 place-items-center rounded-md bg-ink text-white">
      {children}
    </b>
  );
}
