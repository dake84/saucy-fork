import { createContext, useContext } from "react";
import { markUnsaved, type Language } from "./language";

export type Account = {
  /** False until a WorkOS client is configured: the site is read-only then. */
  available: boolean;
  status: "loading" | "signed-out" | "signed-in";
  /** The display name, empty until the account has loaded. */
  name: string;
  /** False for the owner, whose account stays. */
  canDelete: boolean;
  /**
   * Remembers the language for this account. Ignored when signed out. Where
   * the account is not known, it is saved on a later visit.
   */
  saveLanguage: (language: Language) => void;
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
  // Outside the provider, as on the page for a failed load.
  saveLanguage: () => markUnsaved(true),
  signIn: () => {},
  signOut: () => {},
  deleteAccount: async () => {},
});

export const useAccount = () => useContext(AccountContext);
