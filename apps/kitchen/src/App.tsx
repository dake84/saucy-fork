import { useCallback, useEffect, useState } from "react";
import CookMode from "./CookMode";
import { Entrance } from "./Entrance";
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
  const [stored] = useState(loadSession);
  const [session, setSession] = useState<Session | null>(() => {
    if (recipeId !== stored.recipeId) return null;
    if (cooked) return toClosing(stored);
    // After a reload the cook is back at the step, with the microphone off.
    return tapped && start === "talk" ? beforeTalking(stored) : stored;
  });

  const open = useCallback(
    (opened: Session) => {
      storeSession(opened);
      setSession(tapped && start === "talk" ? beforeTalking(opened) : opened);
      // A reload must bring back what is on the stove, not ask again.
      go({ at: "cook", recipeId: opened.recipeId, cooked: false, start }, true);
    },
    [go, start, tapped],
  );
  // "Cooked it" is a step, not a place to come back to with a reload.
  useEffect(() => {
    if (!cooked || !session) return;
    storeSession(session);
    go({ at: "cook", recipeId, cooked: false, start }, true);
  }, [cooked, go, recipeId, session, start]);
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

function Kitchen(props: { onSignIn: () => void }) {
  const { route, go } = useRoute();
  if (route.at !== "cook") return <Home {...props} route={route} go={go} />;
  return <Cook key={route.recipeId ?? ""} {...props} route={route} go={go} />;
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
