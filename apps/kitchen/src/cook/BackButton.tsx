import { Left } from "./icons";

/** Leads back, at the top of a chilli field. */
export function BackButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      className="-ml-2 flex min-h-12 items-center gap-1 pr-3 text-xl font-bold text-white"
      onClick={onClick}
    >
      <Left />
      {children}
    </button>
  );
}
