import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { Down } from "./icons";

/**
 * Scrolls its content and says when there is more of it below. The button sits
 * on the edge below the content, so it never covers any text.
 */
export function Scrollable({
  children,
  as: Box = "div",
  className = "",
  room = "",
  button,
}: {
  children: ReactNode;
  as?: "div" | "main";
  className?: string;
  /** Classes that keep a strip free for the button while it shows. */
  room?: string;
  /** Where the button sits in the closest positioned parent. */
  button: string;
}) {
  const box = useRef<HTMLElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => setMore(!entry.isIntersecting),
      { root: box.current, rootMargin: "0px 0px 12px 0px" },
    );
    observer.observe(end.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <Box
        ref={box as Ref<HTMLDivElement>}
        className={`${className} ${more ? room : ""}`}
      >
        {children}
        <div ref={end} />
      </Box>
      {more && (
        <button
          className={`absolute z-10 grid place-items-center rounded-full bg-ink text-white after:absolute after:-inset-2 ${button}`}
          aria-label="Scroll down"
          onClick={() =>
            box.current?.scrollBy({
              top: box.current.clientHeight * 0.7,
              behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
                ? "auto"
                : "smooth",
            })
          }
        >
          <Down />
        </button>
      )}
    </>
  );
}
