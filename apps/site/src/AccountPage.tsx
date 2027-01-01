import { api } from "@saucy-fork/backend/api";
import { NAME_LENGTH } from "@saucy-fork/backend/reviewLimits";
import { useMutation } from "convex/react";
import { useEffect, useState } from "react";
import { useAccount } from "./account";
import { setLanguage, toLanguage, useLanguage, useText } from "./language";
import { LanguageOptions } from "./LanguageOptions";
import { Problem } from "./Problem";

const heading = "tab text-xl font-bold";
// `words`: with large text, a long word breaks before it widens the page.
const panel =
  "box words grid grid-cols-[minmax(0,1fr)] justify-items-start gap-4 p-gutter sm:p-7";

function NameForm({ current }: { current: string }) {
  const update = useMutation(api.accounts.update);
  const [name, setName] = useState(current);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [problem, setProblem] = useState<unknown>(null);
  const t = useText();

  async function save() {
    setState("saving");
    setProblem(null);
    try {
      await update({ name });
      setName(name.trim());
      setState("saved");
    } catch (error) {
      setProblem(error);
      setState("idle");
    }
  }

  return (
    <form
      className={panel}
      // As for comments: the backend answers, in the site's language.
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (state !== "saving") void save();
      }}
    >
      <label className="grid w-full max-w-sm gap-1.5 text-lg font-bold">
        {t.displayName}
        <input
          className="field font-medium"
          lang=""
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
        {t.nameHint}
      </p>
      {problem !== null && <Problem error={problem} />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          className="printed-button max-w-full min-h-13 bg-ink px-[min(1.5rem,5vw)] text-xl text-white disabled:bg-white"
          disabled={state === "saving"}
        >
          {state === "saving" ? t.saving : t.saveName}
        </button>
        <p role="status" className="text-lg font-bold">
          {state === "saved" && t.saved}
        </p>
      </div>
    </form>
  );
}

function DeleteAccount() {
  const { deleteAccount } = useAccount();
  const [step, setStep] = useState<"idle" | "asking" | "deleting">("idle");
  const [problem, setProblem] = useState<unknown>(null);
  const t = useText();

  async function confirm() {
    setStep("deleting");
    setProblem(null);
    try {
      await deleteAccount();
    } catch (error) {
      setProblem(error);
      setStep("idle");
    }
  }

  return (
    <div className={panel}>
      <p className="max-w-[60ch] text-lg leading-snug">{t.deleteAccountText}</p>
      {problem !== null && <Problem error={problem} />}
      {step === "idle" ? (
        <button
          className="printed-button max-w-full min-h-13 bg-white px-5 text-xl text-chilli"
          onClick={() => setStep("asking")}
        >
          {t.deleteAccount}
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <p className="w-full text-xl font-bold">{t.deleteAccountAsk}</p>
          <button
            className="printed-button max-w-full min-h-13 bg-chilli px-5 text-xl text-white"
            disabled={step === "deleting"}
            onClick={() => void confirm()}
          >
            {step === "deleting" ? t.deleting : t.yesDelete}
          </button>
          <button
            className="text-link max-w-full min-h-11 text-lg"
            autoFocus
            disabled={step === "deleting"}
            onClick={() => setStep("idle")}
          >
            {t.keepAccount}
          </button>
        </div>
      )}
    </div>
  );
}

export function AccountPage() {
  const { available, status, name, canDelete, signIn, signOut, saveLanguage } =
    useAccount();
  const t = useText();
  const language = useLanguage();
  useEffect(() => {
    document.title = `${t.yourAccount} · Saucy Fork`;
  }, [t]);
  return (
    <div className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-8 px-gutter pt-8 pb-16">
      <h1
        data-page-start
        tabIndex={-1}
        className="words text-5xl leading-none font-extrabold outline-none"
      >
        {t.yourAccount}
      </h1>
      {status === "loading" || (status === "signed-in" && !name) ? (
        <div role="status" aria-label={t.loadingAccount}>
          <div className="skeleton h-40" />
        </div>
      ) : status === "signed-out" ? (
        available ? (
          <div>
            <button
              className="printed-button max-w-full min-h-13 bg-ink px-6 text-xl text-white"
              onClick={signIn}
            >
              {t.signInToAccount}
            </button>
            <p className="mt-4 text-lg leading-snug text-soft">{t.ipStored}</p>
          </div>
        ) : (
          <p className="text-xl leading-snug">{t.noAccounts}</p>
        )
      ) : (
        <>
          <section aria-labelledby="profile-title">
            <h2 id="profile-title" className={heading}>
              {t.profile}
            </h2>
            <NameForm current={name} />
          </section>
          <section aria-labelledby="language-title">
            <h2 id="language-title" className={heading}>
              {t.language}
            </h2>
            <div className={panel}>
              <label className="grid w-full max-w-sm gap-1.5 text-lg font-bold">
                {t.siteAndRecipes}
                <select
                  className="field font-medium"
                  value={language}
                  onChange={(event) => {
                    const next = toLanguage(event.target.value);
                    setLanguage(next);
                    saveLanguage(next);
                  }}
                >
                  <LanguageOptions />
                </select>
              </label>
            </div>
          </section>
          <button
            className="printed-button max-w-full min-h-13 justify-self-start bg-white px-5 text-xl"
            onClick={signOut}
          >
            {t.signOut}
          </button>
          {canDelete && (
            <section aria-labelledby="delete-title">
              <h2 id="delete-title" className={heading}>
                {t.deleteAccount}
              </h2>
              <DeleteAccount />
            </section>
          )}
        </>
      )}
    </div>
  );
}
