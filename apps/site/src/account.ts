import { createContext, useContext } from "react";

export type Account = {
  /** False until a WorkOS client is configured: the site is read-only then. */
  available: boolean;
  status: "loading" | "signed-out" | "signed-in";
  /** The display name, empty until the account has loaded. */
  name: string;
  /** False for the owner, whose account stays. */
  canDelete: boolean;
  /** Remembers the recipe language for this account. Ignored when signed out. */
  saveLanguage: (code: string) => void;
  /** Returns to the current page afterwards. */
  signIn: () => void;
  signOut: () => void;
  /** Deletes the account for good and signs out. Rejects if that failed. */
  deleteAccount: () => Promise<void>;
};

export const AccountContext = createContext<Account>({
  available: false,
  status: "signed-out",
  name: "",
  canDelete: false,
  saveLanguage: () => {},
  signIn: () => {},
  signOut: () => {},
  deleteAccount: async () => {},
});

export const useAccount = () => useContext(AccountContext);
