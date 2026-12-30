import type { AuthConfig } from "convex/server";
import { env } from "./_generated/server";

const clientId = env.WORKOS_CLIENT_ID;

// Visitor accounts. With "none" the site works, but nobody can sign in.
export default {
  providers:
    clientId === "none"
      ? []
      : [
          {
            type: "customJwt",
            issuer: "https://api.workos.com/",
            algorithm: "RS256",
            jwks: `https://api.workos.com/sso/jwks/${clientId}`,
            applicationID: clientId,
          },
          {
            type: "customJwt",
            issuer: env.WORKOS_ISSUER!,
            algorithm: "RS256",
            jwks: `https://api.workos.com/sso/jwks/${clientId}`,
          },
        ],
} satisfies AuthConfig;
