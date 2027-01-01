import { ConvexProviderWithAuthKit } from "@convex-dev/workos";
import { AuthKitProvider, useAuth } from "@workos-inc/authkit-react";
import type { ConvexReactClient } from "convex/react";
import { useEffect, type ReactNode } from "react";
import { provideTokens } from "./voice/api";

const clientId = import.meta.env.VITE_WORKOS_CLIENT_ID as string | undefined;
const home = import.meta.env.BASE_URL;

function Tokens({ children }: { children: ReactNode }) {
  const { isLoading, getAccessToken } = useAuth();
  useEffect(() => {
    if (!isLoading) provideTokens(getAccessToken);
  }, [isLoading, getAccessToken]);
  return children;
}

/**
 * The WorkOS login, for the routes and for Convex. Hosted next to the recipe
 * site, both share one session.
 */
export function Login({
  client,
  children,
}: {
  client: ConvexReactClient;
  children: ReactNode;
}) {
  if (!clientId) {
    return (
      <p className="p-6 text-2xl font-bold">
        The kitchen needs a login. Set VITE_WORKOS_CLIENT_ID.
      </p>
    );
  }
  return (
    <AuthKitProvider
      clientId={clientId}
      // Must match a Redirect URI registered in WorkOS.
      redirectUri={location.origin + home}
      // Same as on the recipe site, see AccountProvider there.
      devMode
      onRedirectCallback={({ state }) => {
        // Only ever a query, so it cannot lead to another page.
        const query = (state as { query?: unknown } | null)?.query;
        const known = typeof query === "string" && query.startsWith("?");
        history.replaceState(null, "", home + (known ? query : ""));
      }}
    >
      <ConvexProviderWithAuthKit client={client} useAuth={useAuth}>
        <Tokens>{children}</Tokens>
      </ConvexProviderWithAuthKit>
    </AuthKitProvider>
  );
}
