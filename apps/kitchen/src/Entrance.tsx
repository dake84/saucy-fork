import { useAuth } from "@workos-inc/authkit-react";
import { useEffect, useState } from "react";
import { HttpError, post } from "./voice/api";

const siteUrl = import.meta.env.DEV
  ? `${location.protocol}//${location.hostname}:3000/`
  : "/";

type Refusal = "expired" | "stranger" | "connection";

/** Signs the cook in and lets only the owner of the kitchen pass. */
export function Entrance({ onEnter }: { onEnter: () => void }) {
  const { isLoading, user, signIn, signOut } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const signedOut = !isLoading && (!user || refused === "expired");
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const knock = async () => {
      try {
        await post(
          "/access",
          undefined,
          AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
        );
        if (controller.signal.aborted) return;
        onEnter();
      } catch (cause) {
        if (controller.signal.aborted) return;
        const status = cause instanceof HttpError ? cause.status : 0;
        setRefused(
          status === 401
            ? "expired"
            : status === 403
              ? "stranger"
              : "connection",
        );
      }
    };
    void knock();
    return () => controller.abort();
  }, [attempt, onEnter, userId]);

  const button =
    "printed-button min-h-14 w-full max-w-sm bg-ink text-2xl text-white";
  return (
    <main className="on-chilli grid min-h-dvh content-center gap-4 bg-chilli p-6 text-white">
      <img
        src={`${import.meta.env.BASE_URL}sous-chef-hero.webp`}
        alt=""
        width={144}
        height={144}
        className="h-32 w-32 sm:h-36 sm:w-36"
      />
      <h1 className="text-6xl leading-none font-extrabold">Saucy Fork</h1>
      <div role="status" className="max-w-sm text-2xl leading-snug font-bold">
        {isLoading || (user && !refused)
          ? "Opening the kitchen…"
          : user && refused === "stranger"
            ? "This kitchen is private. Your account works on the recipe site."
            : user && refused === "connection"
              ? "No connection. The kitchen could not be opened."
              : null}
      </div>
      {signedOut && (
        <button
          className={button}
          onClick={() => void signIn({ state: { query: location.search } })}
        >
          Sign in
        </button>
      )}
      {user && refused === "connection" && (
        <button
          className={button}
          onClick={() => {
            setRefused(null);
            setAttempt(attempt + 1);
          }}
        >
          Try again
        </button>
      )}
      {user && refused === "stranger" && (
        <>
          <a
            href={siteUrl}
            className={`${button} grid place-items-center text-center`}
          >
            See the recipes
          </a>
          <button
            className="min-h-12 max-w-sm text-xl font-bold underline decoration-2 underline-offset-4"
            onClick={() =>
              void signOut({ navigate: false }).finally(() => location.reload())
            }
          >
            Use another account
          </button>
        </>
      )}
    </main>
  );
}
