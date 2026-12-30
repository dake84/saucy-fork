import { Component, type ReactNode } from "react";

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
    if (!this.state.failed) return this.props.children;
    return (
      <main className="mx-auto max-w-xl px-5 py-20">
        <h1 className="text-5xl leading-none font-extrabold">
          The cookbook did not open
        </h1>
        <p className="mt-4 text-xl leading-snug">
          Something went wrong while loading it. Your ratings and comments are
          safe.
        </p>
        <button
          className="printed-button mt-8 min-h-14 bg-ink px-6 text-xl text-white"
          onClick={() => location.reload()}
        >
          Load it again
        </button>
      </main>
    );
  }
}
