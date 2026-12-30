import { useCallback, useState } from "react";
import { Entrance } from "./Entrance";
import CookMode from "./CookMode";
import { OpenRecipe } from "./cook/OpenRecipe";
import { loadSession, storeSession, type Session } from "./cook/session";

/** Opens the recipe from `?recipe=<id>`, else the one cooked last. */
function Kitchen({ onSignIn }: { onSignIn: () => void }) {
  const [stored] = useState(loadSession);
  const [recipeId] = useState(() =>
    new URLSearchParams(location.search).get("recipe"),
  );
  const [session, setSession] = useState<Session | null>(
    recipeId && recipeId !== stored.recipeId ? null : stored,
  );

  const open = useCallback((opened: Session) => {
    // A reload must bring back what is on the stove, not ask again.
    const url = new URL(location.href);
    if (opened.recipeId) url.searchParams.set("recipe", opened.recipeId);
    else url.searchParams.delete("recipe");
    history.replaceState(null, "", url);
    storeSession(opened);
    setSession(opened);
  }, []);

  if (!session) {
    return (
      <OpenRecipe
        recipeId={recipeId!}
        running={stored}
        onOpen={open}
        onSignIn={onSignIn}
      />
    );
  }
  return <CookMode initial={session} onSignIn={onSignIn} />;
}

/**
 * Remembers that this browser was let in, so a reload at the stove works
 * without a connection. It protects nothing: the backend checks each request.
 */
const ENTERED = "entered";

export default function App() {
  const [entered, setEntered] = useState(
    () => localStorage.getItem(ENTERED) !== null,
  );
  const enter = useCallback(() => {
    localStorage.setItem(ENTERED, "yes");
    setEntered(true);
  }, []);
  if (!entered) return <Entrance onEnter={enter} />;
  return (
    <Kitchen
      onSignIn={() => {
        localStorage.removeItem(ENTERED);
        setEntered(false);
      }}
    />
  );
}
