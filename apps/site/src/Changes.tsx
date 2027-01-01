import { describe, type Version } from "./dishes";
import { useLanguage, useText } from "./language";

/**
 * What a version changes: the site's words around the recipe's ingredients,
 * each marked with its own language.
 */
export function Changes({
  changes,
  limit,
  lang,
}: {
  changes: Version["changes"];
  limit: number;
  /** Of the recipe. */
  lang: string;
}) {
  const language = useLanguage();
  const t = useText();
  return (
    <>
      {describe(t, changes, limit).map(({ text, name }, index) =>
        name && lang !== language ? (
          <span key={index} lang={lang}>
            {text}
          </span>
        ) : (
          text
        ),
      )}
    </>
  );
}
