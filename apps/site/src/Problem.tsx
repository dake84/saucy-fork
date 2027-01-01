import { Warning } from "./icons";
import { useText } from "./language";
import { messageOf } from "./messageOf";

/** Takes the error itself, so that it follows a change of language. */
export function Problem({ error }: { error: unknown }) {
  const t = useText();
  return (
    <p
      role="alert"
      className="flex items-start gap-2 text-lg leading-snug font-bold text-chilli"
    >
      <Warning className="mt-0.5 size-5.5" />
      {messageOf(t, error)}
    </p>
  );
}
