import { Component, type ReactNode } from 'react';

/** Last line of defence: a render error shows a recoverable message instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-md p-8 text-center">
        <h1 className="text-xl font-semibold text-ink">Something went wrong</h1>
        <p className="mt-2 text-sm text-ink-2">The page hit an unexpected error. Reloading usually fixes it; the match keeps running.</p>
        <button type="button" onClick={() => location.reload()} className="mt-5 inline-flex h-11 items-center rounded-full bg-ink px-5 text-sm font-medium text-white">
          Reload
        </button>
      </div>
    );
  }
}
