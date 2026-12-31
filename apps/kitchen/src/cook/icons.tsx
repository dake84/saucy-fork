import type { ReactNode } from "react";

const icon = (paths: ReactNode) =>
  function Icon({ className = "size-7" }: { className?: string }) {
    return (
      <svg
        viewBox="0 0 24 24"
        className={`shrink-0 ${className}`}
        fill="none"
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

const microphone = (
  <>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </>
);

export const Close = icon(<path d="M5 5l14 14M19 5L5 19" />);
export const Microphone = icon(microphone);
export const MicrophoneOff = icon(
  <>
    {microphone}
    <path d="M4 3l16 18" />
  </>,
);
export const Speaker = icon(
  <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />,
);
export const Warning = icon(
  <path d="M12 4L2.8 20h18.4zM12 10.5v4M12 17.2v.1" />,
);
export const Stopwatch = icon(
  <path d="M12 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM12 9.5v4l2.5 1.5M9.5 2.5h5M12 2.5V6M18.5 6l1.5 1.5" />,
);
export const Bell = icon(
  <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 21h4" />,
);
export const Keyboard = icon(
  <>
    <rect x="2.5" y="6" width="19" height="12" rx="2" />
    <path d="M6.5 10h.1M10 10h.1M14 10h.1M17.5 10h.1M8 14h8" />
  </>,
);
export const Left = icon(<path d="M15 5l-7 7 7 7" />);
export const Right = icon(<path d="M9 5l7 7-7 7" />);
export const Plus = icon(<path d="M12 5v14M5 12h14" />);
export const Minus = icon(<path d="M5 12h14" />);
export const Camera = icon(
  <>
    <path d="M3 8h4l2-3h6l2 3h4v11H3z" />
    <circle cx="12" cy="13" r="3.4" />
  </>,
);
export const Down = icon(<path d="M5 9l7 7 7-7" />);
