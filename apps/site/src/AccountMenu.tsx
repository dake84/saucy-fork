import { useEffect, useRef, useState } from "react";
import { useAccount } from "./account";
import { Down, Person } from "./icons";
import { useText } from "./language";
import { Link } from "./Link";

const item =
  "flex min-h-11 w-full items-center rounded-lg px-3 text-left text-lg font-bold hover:bg-ground";

/** Sign in, or the account's menu. Nothing while accounts are not configured. */
export function AccountMenu() {
  const { available, status, name, signIn, signOut } = useAccount();
  const [open, setOpen] = useState(false);
  const t = useText();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      box.current?.querySelector("button")?.focus();
    };
    addEventListener("pointerdown", outside);
    addEventListener("focusin", outside);
    addEventListener("keydown", escape);
    return () => {
      removeEventListener("pointerdown", outside);
      removeEventListener("focusin", outside);
      removeEventListener("keydown", escape);
    };
  }, [open]);

  if (!available) return null;
  if (status !== "signed-in") {
    return (
      <button
        // Keeps its place while the session loads, so the bar does not jump.
        className={`min-h-11 shrink-0 text-lg font-bold whitespace-nowrap hover:underline hover:decoration-2 hover:underline-offset-4 ${status === "loading" ? "invisible" : ""}`}
        onClick={signIn}
      >
        {t.signIn}
      </button>
    );
  }
  return (
    <div ref={box} className="relative shrink-0">
      <button
        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border-3 border-ink bg-white px-2 text-lg leading-none font-extrabold hover:bg-ground @min-[40rem]/page:px-2.5"
        aria-expanded={open}
        aria-label={name ? t.accountOf(name) : t.account}
        onClick={() => setOpen(!open)}
      >
        <Person className="size-5.5" />
        <span className="max-w-40 truncate @max-[58rem]/page:hidden" lang="">
          {name}
        </span>
        <Down className="size-4 @max-[58rem]/page:hidden" />
      </button>
      {open && (
        <div className="box absolute top-full right-0 z-40 mt-2 w-[min(15rem,calc(100vw-2.5rem))] p-1.5">
          <p
            className="px-3 py-2 text-lg leading-snug text-soft wrap-anywhere"
            lang=""
          >
            {name}
          </p>
          <div onClick={() => setOpen(false)}>
            <Link to="/account" className={item}>
              {t.account}
            </Link>
          </div>
          <button className={item} onClick={signOut}>
            {t.signOut}
          </button>
        </div>
      )}
    </div>
  );
}
