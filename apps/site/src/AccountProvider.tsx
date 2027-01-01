import { ConvexProviderWithAuthKit } from "@convex-dev/workos";
import { api } from "@saucy-fork/backend/api";
import { AuthKitProvider, useAuth } from "@workos-inc/authkit-react";
import {
  ConvexProvider,
  useAction,
  useConvexAuth,
  useMutation,
  useQuery,
  type ConvexReactClient,
} from "convex/react";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { AccountContext, type Account } from "./account";
import {
  currentLanguage,
  hasUnsavedChoice,
  markUnsaved,
  setLanguage,
  toLanguage,
} from "./language";
import { callbackUrl, currentPath, redirect } from "./router";

const clientId = import.meta.env.VITE_WORKOS_CLIENT_ID as string | undefined;
// Must match a Redirect URI registered in WorkOS, and lead to /callback.
const redirectUri =
  (import.meta.env.VITE_WORKOS_REDIRECT_URI as string | undefined) ||
  callbackUrl;

function WorkOsAccount({ children }: { children: ReactNode }) {
  const { signIn, signOut } = useAuth();
  // Not AuthKit's own state: Convex must have accepted the token, too.
  const { isLoading, isAuthenticated } = useConvexAuth();
  const profile = useQuery(api.accounts.me, isAuthenticated ? {} : "skip");
  const join = useMutation(api.accounts.join);
  const update = useMutation(api.accounts.update);
  const remove = useAction(api.accounts.remove);
  const deleting = useRef(false);
  useEffect(() => {
    // A deleted account has no profile either. Joining again would still be
    // under way when the page reloads, and the browser would ask to stay.
    if (profile === null && isAuthenticated && !deleting.current) {
      join().catch(() => {});
    }
  }, [profile, isAuthenticated, join]);
  // Wins over this browser's choice, also when changed on another device.
  // Only a choice that never reached the account goes the other way.
  const known = !!profile;
  const language = profile?.language;
  useEffect(() => {
    if (!known) {
      // Signed out, so there is no account the choice could be missing in.
      if (!isLoading && !isAuthenticated) markUnsaved(false);
    } else if (hasUnsavedChoice() && language !== currentLanguage()) {
      update({ language: currentLanguage() })
        .then(() => markUnsaved(false))
        .catch(() => {});
    } else {
      markUnsaved(false);
      if (language) setLanguage(toLanguage(language));
    }
  }, [known, language, isLoading, isAuthenticated, update]);

  const account = useMemo<Account>(() => {
    // Stays on the page, so no sign-out address needs to be registered.
    const leave = () =>
      void signOut({ navigate: false }).finally(() => location.reload());
    return {
      available: true,
      status: isLoading
        ? "loading"
        : isAuthenticated
          ? "signed-in"
          : "signed-out",
      name: profile?.name ?? "",
      canDelete: profile?.canDelete ?? false,
      saveLanguage: (code) => {
        // The choice already applies here, saving it can wait for next time.
        if (isAuthenticated) update({ language: code }).catch(() => {});
        else if (isLoading) markUnsaved(true);
      },
      signIn: () => {
        // A sign-in started at /login has no page to return to.
        const returnTo = currentPath() === "/login" ? "/" : currentPath();
        void signIn({ state: { returnTo } });
      },
      signOut: leave,
      deleteAccount: async () => {
        deleting.current = true;
        try {
          await remove({});
        } catch (error) {
          deleting.current = false;
          throw error;
        }
        leave();
      },
    };
  }, [isLoading, isAuthenticated, profile, update, remove, signIn, signOut]);
  return <AccountContext value={account}>{children}</AccountContext>;
}

/** Connects Convex, with visitor accounts if they are configured. */
export function AccountProvider({
  client,
  children,
}: {
  client: ConvexReactClient;
  children: ReactNode;
}) {
  if (!clientId) {
    return <ConvexProvider client={client}>{children}</ConvexProvider>;
  }
  return (
    <AuthKitProvider
      clientId={clientId}
      redirectUri={redirectUri}
      // Keeps the session in this browser's storage. The cookie alternative
      // needs a paid WorkOS domain, or browsers block it as third-party.
      devMode
      onRedirectCallback={({ state }) => {
        const returnTo = (state as { returnTo?: unknown } | null)?.returnTo;
        const known =
          typeof returnTo === "string" && /^\/(?!\/)/.test(returnTo);
        redirect(known ? returnTo : "/");
      }}
    >
      <ConvexProviderWithAuthKit client={client} useAuth={useAuth}>
        <WorkOsAccount>{children}</WorkOsAccount>
      </ConvexProviderWithAuthKit>
    </AuthKitProvider>
  );
}
