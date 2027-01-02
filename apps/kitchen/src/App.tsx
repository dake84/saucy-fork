import { useCallback, useEffect, useState } from "react";
import { useAccount } from "./account";
import CookMode from "./CookMode";
import { OpenRecipe } from "./cook/OpenRecipe";
import {
  beforeTalking,
  loadSession,
  storeSession,
  toClosing,
  type Session,
} from "./cook/session";
import { Home } from "./home/Home";
import { useRoute, type Route } from "./route";

/** Cooks the recipe of the address, or goes on where the cook left off. */
function Cook({
  route: { recipeId, cooked, start, tapped },
  go,
  onSignIn,
}: {
  route: Extract<Route, { at: "cook" }>;
  go: (route: Route, replace?: boolean) => void;
  onSignIn: () => void;
}) {
  const { role } = useAccount();
  const [stored] = useState(() => loadSession(role));
  const [session, setSession] = useState<Session | null>(() => {
    if (recipeId !== stored.recipeId) return null;
    if (cooked) return toClosing(stored);
    // After a reload the cook is back at the step, with the microphone off.
    return tapped && start === "talk" ? beforeTalking(stored) : stored;
  });

  const open = useCallback(
    (opened: Session) => {
      storeSession(opened, role);
      setSession(tapped && start === "talk" ? beforeTalking(opened) : opened);
      // A reload must bring back what is on the stove, not ask again.
      go({ at: "cook", recipeId: opened.recipeId, cooked: false, start }, true);
    },
    [go, role, start, tapped],
  );
  // "Cooked it" is a step, not a place to come back to with a reload.
  useEffect(() => {
    if (!cooked || !session) return;
    storeSession(session, role, ["phase", "step", "proposal"]);
    go({ at: "cook", recipeId, cooked: false, start }, true);
  }, [cooked, go, recipeId, role, session, start]);
  const home = () => go({ at: "home" });

  if (!session) {
    return (
      <OpenRecipe
        recipeId={recipeId}
        running={stored}
        onOpen={(opened) =>
          open(
            cooked && opened.recipeId === recipeId ? toClosing(opened) : opened,
          )
        }
        onHome={home}
        onSignIn={onSignIn}
      />
    );
  }
  return (
    <CookMode
      initial={session}
      start={start}
      onHome={home}
      onSignIn={onSignIn}
    />
  );
}

export default function App() {
  const { signIn } = useAccount();
  const { route, go } = useRoute();
  if (route.at !== "cook") {
    return <Home onSignIn={signIn} route={route} go={go} />;
  }
  const key = route.recipeId ?? "";
  return <Cook key={key} onSignIn={signIn} route={route} go={go} />;
}
