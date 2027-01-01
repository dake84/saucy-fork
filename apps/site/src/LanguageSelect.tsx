import { useAccount } from "./account";
import { Down, Globe } from "./icons";
import {
  languageNames,
  setLanguage,
  toLanguage,
  useLanguage,
} from "./language";
import { LanguageOptions } from "./LanguageOptions";
import { messages } from "./messages";

/** The one choice for the site's words and its recipes. */
export function LanguageSelect({ className = "" }: { className?: string }) {
  const { saveLanguage } = useAccount();
  const value = useLanguage();
  return (
    <label
      className={`relative inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border-3 border-ink bg-white px-2 text-lg leading-none font-extrabold hover:bg-ground has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink @min-[40rem]/page:px-2.5 ${className}`}
    >
      <Globe className="size-5" />
      <span aria-hidden className="uppercase @min-[40rem]/page:hidden">
        {value}
      </span>
      <span aria-hidden className="@max-[40rem]/page:hidden">
        {languageNames[value]}
      </span>
      <Down className="size-4 @max-[40rem]/page:hidden" />
      {/* Lies unseen over the label and its frame, so all of it opens the list. */}
      <select
        aria-label={messages[value].language}
        value={value}
        onChange={(event) => {
          const next = toLanguage(event.target.value);
          setLanguage(next);
          saveLanguage(next);
        }}
        className="absolute -top-[3px] -left-[3px] h-[calc(100%+6px)] w-[calc(100%+6px)] cursor-pointer text-base text-ink opacity-0"
      >
        <LanguageOptions />
      </select>
    </label>
  );
}
