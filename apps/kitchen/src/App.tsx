import { useCallback, useState } from "react";
import CookMode from "./CookMode";
import { OpenRecipe } from "./cook/OpenRecipe";
import { loadSession, storeSession, type Session } from "./cook/session";

/** Opens the recipe from `?recipe=<id>`, else the one cooked last. */
function Kitchen({
  passcode,
  onNewPasscode,
}: {
  passcode: string;
  onNewPasscode: () => void;
}) {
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
        passcode={passcode}
        recipeId={recipeId!}
        running={stored}
        onOpen={open}
        onNewPasscode={onNewPasscode}
      />
    );
  }
  return (
    <CookMode
      passcode={passcode}
      initial={session}
      onNewPasscode={onNewPasscode}
    />
  );
}

export default function App() {
  const [passcode, setPasscode] = useState(
    () => localStorage.getItem("passcode") ?? "",
  );
  if (passcode) {
    return (
      <Kitchen
        passcode={passcode}
        onNewPasscode={() => {
          localStorage.removeItem("passcode");
          setPasscode("");
        }}
      />
    );
  }

  return (
    <form
      className="on-chilli grid min-h-dvh content-center gap-4 bg-chilli p-6"
      onSubmit={(event) => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get(
          "passcode",
        ) as string;
        localStorage.setItem("passcode", value);
        setPasscode(value);
      }}
    >
      <img
        src={`${import.meta.env.BASE_URL}sous-chef-hero.webp`}
        alt=""
        width={144}
        height={144}
        className="h-32 w-32 sm:h-36 sm:w-36"
      />
      <h1 className="text-6xl leading-none font-extrabold text-white">
        Saucy Fork
      </h1>
      <input
        name="passcode"
        type="password"
        required
        aria-label="Passcode"
        placeholder="Passcode"
        className="field w-full max-w-sm flex-none"
      />
      <button className="printed-button min-h-14 w-full max-w-sm bg-ink text-2xl text-white">
        Enter
      </button>
    </form>
  );
}
