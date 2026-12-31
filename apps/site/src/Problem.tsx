import { Warning } from "./icons";

export function Problem({ children }: { children: string }) {
  return (
    <p
      role="alert"
      className="flex items-start gap-2 text-lg leading-snug font-bold text-chilli"
    >
      <Warning className="mt-0.5 size-5.5" />
      {children}
    </p>
  );
}
