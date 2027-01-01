import { Component, useEffect, type ReactNode } from "react";
import { useText } from "./language";
import { LanguageSelect } from "./LanguageSelect";

function Failed() {
  const t = useText();
  useEffect(() => {
    document.title = `${t.loadErrorTitle} · Saucy Fork`;
  }, [t]);
  return (
    <main className="@container/page mx-auto max-w-xl px-5 py-20">
      <LanguageSelect className="mb-8" />
      <h1 className="words text-[min(3rem,13vw)] leading-none font-extrabold">
        {t.loadErrorTitle}
      </h1>
      <p className="mt-4 text-xl leading-snug">{t.loadErrorText}</p>
      <button
        className="printed-button mt-8 min-h-14 bg-ink px-6 text-xl text-white"
        onClick={() => location.reload()}
      >
        {t.loadAgain}
      </button>
    </main>
  );
}

/** A failed query throws while rendering, so it ends up here. */
export class LoadError extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <Failed /> : this.props.children;
  }
}
