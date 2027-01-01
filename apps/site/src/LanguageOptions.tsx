import { LANGUAGES, languageNames } from "./language";

export const LanguageOptions = () =>
  LANGUAGES.map((code) => (
    <option key={code} value={code} lang={code}>
      {languageNames[code]}
    </option>
  ));
