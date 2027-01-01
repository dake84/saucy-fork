import { useAuth } from "@workos-inc/authkit-react";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AccountContext, useAccount, type Role } from "./account";
import { setVoiceLeft } from "./voice/allowance";
import { HttpError, post } from "./voice/api";

/**
 * Remembers that this browser is the owner's, so a reload at the stove works
 * without a connection. It protects nothing: the backend checks each request.
 */
const ENTERED = "entered";

/** Finds out who is here, and lets everyone in. */
export function AccountGate({ children }: { children: ReactNode }) {
  const { isLoading, user, signIn, signOut } = useAuth();
  const [owner, setOwner] = useState(
    () => localStorage.getItem(ENTERED) !== null,
  );
  /** The account that was found not to be the owner's. */
  const [known, setKnown] = useState<{ userId: string; guest: boolean }>();
  const [unreachable, setUnreachable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const userId = user?.id;
  // Without a connection, nobody can tell whether the owner is still signed in.
  const signedOut = !isLoading && !user && navigator.onLine;

  useEffect(() => {
    if (signedOut) localStorage.removeItem(ENTERED);
  }, [signedOut]);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const leave = (guest: boolean) => {
      localStorage.removeItem(ENTERED);
      setOwner(false);
      setKnown({ userId, guest });
    };
    const knock = async () => {
      try {
        const response = await post(
          "/access",
          undefined,
          AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
        );
        if (controller.signal.aborted) return;
        setUnreachable(false);
        if (response.status === 204) {
          localStorage.setItem(ENTERED, "yes");
          setOwner(true);
          return;
        }
        const { left } = (await response.json()) as { left: number };
        setVoiceLeft(left);
        leave(true);
      } catch (cause) {
        if (controller.signal.aborted) return;
        // Revyl's preview build may meet a backend without the demo. That one
        // answers 403 to everyone but the owner, who read and cook as without
        // an account.
        if (cause instanceof HttpError && cause.status === 403) leave(false);
        else setUnreachable(true);
      }
    };
    void knock();
    return () => controller.abort();
  }, [attempt, userId]);

  const mine = user && known?.userId === user.id ? known : null;
  const role: Role | null =
    owner && !signedOut
      ? "owner"
      : mine
        ? mine.guest
          ? "guest"
          : "visitor"
        : (!isLoading && !user) || unreachable
          ? "visitor"
          : null;

  const enter = useCallback(() => {
    localStorage.removeItem(ENTERED);
    void signIn({ state: { query: location.search } });
  }, [signIn]);
  const leave = useCallback(() => {
    localStorage.removeItem(ENTERED);
    void signOut({ navigate: false }).finally(() => location.reload());
  }, [signOut]);
  const account = useMemo(
    () => role && { role, signIn: enter, signOut: leave },
    [role, enter, leave],
  );

  if (!account) {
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
        <p role="status" className="text-2xl leading-snug font-bold">
          Opening the kitchen…
        </p>
      </main>
    );
  }
  return (
    <AccountContext value={account}>
      <Fragment key={account.role}>
        {user && unreachable && account.role === "visitor" && (
          <p role="alert" className="bg-white p-4 text-xl font-bold">
            No connection to your account. Recipes still open.{" "}
            <button
              className="min-h-12 underline decoration-2 underline-offset-3"
              onClick={() => {
                setUnreachable(false);
                setAttempt(attempt + 1);
              }}
            >
              Try again
            </button>
          </p>
        )}
        {children}
      </Fragment>
    </AccountContext>
  );
}

/** One sentence in place of what needs voice or AI. */
export function SignInFor({
  what,
  className = "",
  noted = false,
}: {
  what: string;
  className?: string;
  /** The page already says what is stored about who writes. */
  noted?: boolean;
}) {
  const { signIn } = useAccount();
  return (
    <p className={`text-xl leading-snug font-bold ${className}`}>
      <button
        type="button"
        className="inline-block min-h-12 underline decoration-2 underline-offset-3"
        onClick={signIn}
      >
        Sign in
      </button>{" "}
      to {what}.
      {!noted && (
        <span className="mt-1 block text-lg font-normal">
          When you write something or use voice or AI, we store your IP address
          for 30 days.
        </span>
      )}
    </p>
  );
}
