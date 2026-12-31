import type { ReactNode } from "react";

/** A full screen with one message and what to do about it. */
export function Notice({
  title,
  text,
  children,
}: {
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <main
      role="status"
      className="on-chilli grid min-h-dvh content-center bg-chilli px-6 py-12 text-white"
    >
      <div className="mx-auto grid w-full max-w-3xl gap-4">
        <h1 className="text-6xl leading-none font-extrabold text-balance">
          {title}
        </h1>
        {text && (
          <p className="text-2xl leading-snug font-bold wrap-anywhere">
            {text}
          </p>
        )}
        <div className="mt-4 grid max-w-lg gap-4 pr-1">{children}</div>
      </div>
    </main>
  );
}

export function Button({
  quiet = false,
  onClick,
  children,
}: {
  quiet?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      className={`printed-button min-h-16 w-full px-4 py-2 text-2xl leading-tight wrap-anywhere ${
        quiet ? "bg-white text-ink" : "bg-ink text-white"
      }`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
