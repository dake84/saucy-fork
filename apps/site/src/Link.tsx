import type { AnchorHTMLAttributes } from "react";
import { href, navigate } from "./router";

/** A link inside the site. New tabs and copied addresses work as usual. */
export function Link({
  to,
  opens,
  onClick,
  ...props
}: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  to: string;
  /** The dish on this page that the link opens. */
  opens?: string;
}) {
  return (
    <a
      {...props}
      href={href(to)}
      onClick={(event) => {
        onClick?.(event);
        const { button, metaKey, ctrlKey, shiftKey, altKey } = event;
        if (event.defaultPrevented || button !== 0) return;
        if (metaKey || ctrlKey || shiftKey || altKey) return;
        event.preventDefault();
        navigate(to, opens);
      }}
    />
  );
}
