import { api } from "@saucy-fork/backend/api";
import { NAME_LENGTH } from "@saucy-fork/backend/reviewLimits";
import { useMutation } from "convex/react";
import { useEffect, useState } from "react";
import { useAccount } from "./account";
import { languageLabel, setLanguage } from "./language";
import { messageOf } from "./messageOf";
import { Problem } from "./Problem";

const heading = "tab text-xl font-bold";
const panel = "box grid justify-items-start gap-4 p-5 sm:p-7";

function NameForm({ current }: { current: string }) {
  const update = useMutation(api.accounts.update);
  const [name, setName] = useState(current);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [problem, setProblem] = useState("");

  async function save() {
    setState("saving");
    setProblem("");
    try {
      await update({ name });
      setName(name.trim());
      setState("saved");
    } catch (error) {
      setProblem(messageOf(error));
      setState("idle");
    }
  }

  return (
    <form
      className={panel}
      onSubmit={(event) => {
        event.preventDefault();
        if (state !== "saving") void save();
      }}
    >
      <label className="grid w-full max-w-sm gap-1.5 text-lg font-bold">
        Display name
        <input
          className="field font-medium"
          required
          autoComplete="nickname"
          maxLength={NAME_LENGTH}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setState("idle");
          }}
        />
      </label>
      <p className="max-w-[60ch] text-lg leading-snug text-soft">
        Shown with your comments, old and new. Your email address is never
        shown.
      </p>
      {problem && <Problem>{problem}</Problem>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          className="printed-button min-h-13 bg-ink px-6 text-xl text-white disabled:bg-white"
          disabled={state === "saving"}
        >
          {state === "saving" ? "Saving" : "Save name"}
        </button>
        <p role="status" className="text-lg font-bold">
          {state === "saved" && "Saved"}
        </p>
      </div>
    </form>
  );
}

function DeleteAccount() {
  const { deleteAccount } = useAccount();
  const [step, setStep] = useState<"idle" | "asking" | "deleting">("idle");
  const [problem, setProblem] = useState("");

  async function confirm() {
    setStep("deleting");
    setProblem("");
    try {
      await deleteAccount();
    } catch (error) {
      setProblem(messageOf(error));
      setStep("idle");
    }
  }

  return (
    <div className={panel}>
      <p className="max-w-[60ch] text-lg leading-snug">
        Your ratings and comments stay, under a new made-up name that no longer
        leads to you. The text of your comments stays as written, so first
        delete any that say something about you.
      </p>
      {problem && <Problem>{problem}</Problem>}
      {step === "idle" ? (
        <button
          className="printed-button min-h-13 bg-white px-5 text-xl text-chilli"
          onClick={() => setStep("asking")}
        >
          Delete account
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <p className="w-full text-xl font-bold">
            Delete your account for good?
          </p>
          <button
            className="printed-button min-h-13 bg-chilli px-5 text-xl text-white"
            disabled={step === "deleting"}
            onClick={() => void confirm()}
          >
            {step === "deleting" ? "Deleting" : "Yes, delete it"}
          </button>
          <button
            className="text-link min-h-11 text-lg"
            autoFocus
            disabled={step === "deleting"}
            onClick={() => setStep("idle")}
          >
            Keep my account
          </button>
        </div>
      )}
    </div>
  );
}

export function AccountPage({
  languages,
  language,
}: {
  languages: string[];
  language: string;
}) {
  const { available, status, name, canDelete, signIn, signOut, saveLanguage } =
    useAccount();
  useEffect(() => {
    document.title = "Your account · Saucy Fork";
  }, []);
  return (
    <div className="mx-auto grid max-w-2xl gap-8 px-5 pt-8 pb-16">
      <h1
        data-page-start
        tabIndex={-1}
        className="text-5xl leading-none font-extrabold outline-none"
      >
        Your account
      </h1>
      {status === "loading" || (status === "signed-in" && !name) ? (
        <div role="status" aria-label="Loading your account">
          <div className="skeleton h-40" />
        </div>
      ) : status === "signed-out" ? (
        available ? (
          <button
            className="printed-button min-h-13 justify-self-start bg-ink px-6 text-xl text-white"
            onClick={signIn}
          >
            Sign in to see your account
          </button>
        ) : (
          <p className="text-xl leading-snug">This site has no accounts.</p>
        )
      ) : (
        <>
          <section aria-labelledby="profile-title">
            <h2 id="profile-title" className={heading}>
              Profile
            </h2>
            <NameForm current={name} />
          </section>
          <section aria-labelledby="language-title">
            <h2 id="language-title" className={heading}>
              Language
            </h2>
            <div className={panel}>
              <label className="grid w-full max-w-sm gap-1.5 text-lg font-bold">
                Recipe language
                <select
                  className="field font-medium"
                  value={language}
                  onChange={(event) => {
                    setLanguage(event.target.value);
                    saveLanguage(event.target.value);
                  }}
                >
                  {(languages.length ? languages : [language]).map((code) => (
                    <option key={code} value={code}>
                      {languageLabel(code)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>
          <button
            className="printed-button min-h-13 justify-self-start bg-white px-5 text-xl"
            onClick={signOut}
          >
            Sign out
          </button>
          {canDelete && (
            <section aria-labelledby="delete-title">
              <h2 id="delete-title" className={heading}>
                Delete account
              </h2>
              <DeleteAccount />
            </section>
          )}
        </>
      )}
    </div>
  );
}
