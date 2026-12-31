import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

type State = { failed: boolean };

/** Last-resort screen if rendering ever throws, so visitors never see a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // No error-reporting service is configured; keep the details in the console for debugging.
    console.error("ZURUV site error:", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center">
        <h1 className="text-3xl font-extrabold text-navy">Something went wrong</h1>
        <p className="mt-3 text-muted">Please reload the page. If the problem continues, try again later.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-6 inline-flex h-11 items-center rounded-full bg-primary px-6 font-semibold text-white hover:bg-primary-dark"
        >
          Reload page
        </button>
      </main>
    );
  }
}
