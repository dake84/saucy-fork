import type { ReactNode } from "react";

const icon = (paths: ReactNode, fill = "none") =>
  function Icon({ className = "size-6" }: { className?: string }) {
    return (
      <svg
        viewBox="0 0 24 24"
        className={`shrink-0 ${className}`}
        fill={fill}
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {paths}
      </svg>
    );
  };

const star = (
  <path d="M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2l-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z" />
);

export const Star = icon(star, "currentColor");
export const StarOutline = icon(star);
export const Fork = icon(
  <>
    <circle cx="6" cy="5" r="2.3" />
    <circle cx="18" cy="5" r="2.3" />
    <circle cx="12" cy="19" r="2.3" />
    <path d="M6 7.5V9a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V7.5M12 12v4.5" />
  </>,
);
export const Forward = icon(<path d="M4 12h15M13 6l6 6-6 6" />);
export const Back = icon(<path d="M20 12H5M11 6l-6 6 6 6" />);
export const Down = icon(<path d="M5 9l7 7 7-7" />);
export const Search = icon(
  <>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M15.5 15.5L21 21" />
  </>,
);
export const Plus = icon(<path d="M12 5v14M5 12h14" />);
export const Close = icon(<path d="M5 5l14 14M19 5L5 19" />);
export const CopyLink = icon(
  <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L12 5.6M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />,
);
export const Check = icon(<path d="M4 12.5l5.5 5.5L20 6.5" />);
export const Stopwatch = icon(
  <path d="M12 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM12 9.5v4l2.5 1.5M9.5 2.5h5M12 2.5V6M18.5 6l1.5 1.5" />,
);
export const Pan = icon(
  <path d="M2.5 11h13v2.5a5 5 0 0 1-5 5h-3a5 5 0 0 1-5-5zM15.5 12.5H22M6 7.5c-1-1.2 1-1.8 0-3M10.5 7.5c-1-1.2 1-1.8 0-3" />,
);
export const Warning = icon(
  <path d="M12 4L2.8 20h18.4zM12 10.5v4M12 17.2v.1" />,
);
export const Person = icon(
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4.5 20.5c1-4 4-6 7.5-6s6.5 2 7.5 6" />
  </>,
);
export const Globe = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18" />
  </>,
);
