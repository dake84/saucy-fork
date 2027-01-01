import { createContext, useContext } from "react";

/**
 * The owner has their kitchen. A guest has an account and uses the demo: it
 * keeps everything in this browser. A visitor has no account: they read and
 * cook, without voice or AI.
 */
export type Role = "owner" | "guest" | "visitor";

/**
 * Where this browser keeps unfinished work. What the owner left is not shown to
 * anyone else, also not after signing out, and is there when they come back.
 */
export const storageKey = (name: string, role: Role) =>
  role === "owner" ? name : `${name}-here`;

export type Account = {
  role: Role;
  signIn: () => void;
  signOut: () => void;
};

export const AccountContext = createContext<Account | null>(null);

export function useAccount(): Account {
  const account = useContext(AccountContext);
  if (!account) throw new Error("No account");
  return account;
}
