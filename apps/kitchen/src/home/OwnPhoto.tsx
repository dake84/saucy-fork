import { useRef, useState, type ChangeEvent, type MouseEvent } from "react";
import { ProblemNote } from "../cook/Dock";
import { Camera } from "../cook/icons";
import { HttpError, post } from "../voice/api";
import { Box } from "./parts";
import { PhotoError, prepareDishPhoto } from "./photo";

type Problem = { text: string; kind: "chat" | "login" | "reply" };

/** What to say when the photo did not arrive. The picture before is still there. */
function problemOf(cause: unknown): Problem {
  // The same file would fail again, so there is nothing to try once more.
  if (cause instanceof PhotoError) {
    return { text: cause.message, kind: "reply" };
  }
  const status = cause instanceof HttpError ? cause.status : 0;
  if (status === 401 || status === 403) {
    return { text: "Please sign in again.", kind: "login" };
  }
  if (status === 413 || status === 415) {
    return { text: (cause as HttpError).message, kind: "reply" };
  }
  return {
    text: status
      ? "Your photo was not saved."
      : "Your photo was not saved, there is no connection.",
    kind: "chat",
  };
}

const choice =
  "printed-button flex min-h-16 min-w-0 cursor-pointer flex-col items-center justify-center bg-white px-2 py-1 text-center text-xl leading-tight has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink has-aria-disabled:cursor-default has-aria-disabled:border-soft has-aria-disabled:text-soft has-aria-disabled:shadow-none";

/**
 * Offers to give a version of a dish the cook's own photo. Only where the
 * backend takes one.
 */
export function OwnPhoto({
  recipeId,
  onSignIn,
}: {
  recipeId: string;
  onSignIn: () => void;
}) {
  const [state, setState] = useState<"ready" | "saving" | "saved">("ready");
  const [problem, setProblem] = useState<Problem | null>(null);
  /** Kept, so that trying again needs no second picture. */
  const chosen = useRef<File>(null);
  const chooser = useRef<HTMLInputElement>(null);

  const send = async (file: File) => {
    chosen.current = file;
    setState("saving");
    setProblem(null);
    try {
      const photo = await prepareDishPhoto(file);
      await post(
        `/dish-photo?recipeId=${encodeURIComponent(recipeId)}`,
        photo,
        // A large photo over a slow connection takes a while.
        AbortSignal.timeout(180_000),
      );
      setState("saved");
    } catch (cause) {
      setState("ready");
      setProblem(problemOf(cause));
    }
  };
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // The same photo can be chosen once more.
    event.target.value = "";
    if (file && state !== "saving") void send(file);
  };
  const retry = () => {
    // The button goes away, and the focus would go with it.
    chooser.current?.focus();
    void send(chosen.current!);
  };
  const input = {
    type: "file",
    accept: "image/*",
    // Android's picker for images offers no camera, so ask for it.
    capture: "environment" as const,
    className: "sr-only",
    // Not `disabled`, which would drop the focus while the photo is saved.
    "aria-disabled": state === "saving" || undefined,
    onClick: (event: MouseEvent) => {
      if (state === "saving") event.preventDefault();
    },
    onChange: pick,
  };

  return (
    <Box
      title="Your photo"
      className="grid gap-3 p-4 text-ink [&_:focus-visible]:outline-ink"
    >
      <p>
        Cooked it? Your photo becomes the picture of this recipe and is public
        with it on the recipe site.
      </p>
      <div className="grid pr-1 pb-1">
        <label className={choice}>
          <input {...input} ref={chooser} />
          <Camera className="size-6" />
          {/* As `capture` does: the camera on a phone, files on a computer. */}
          <span className="pointer-fine:hidden">Take photo</span>
          <span className="hidden pointer-fine:inline">Choose picture</span>
        </label>
      </div>
      {state !== "ready" && (
        <p role="status" className="font-bold">
          {state === "saving"
            ? "Saving your photo…"
            : "Saved. Your photo is the picture now."}
        </p>
      )}
      <ProblemNote
        conversation={{ problem, dismissProblem: () => setProblem(null) }}
        onRetry={retry}
        onSignIn={onSignIn}
      />
    </Box>
  );
}
