import { Component, type ReactNode } from 'react';
import { buttonClass } from '../components/ui/Button';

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
        <button type="button" onClick={() => location.reload()} className={buttonClass('primary', 'md', 'mt-5')}>
          Reload
        </button>
      </div>
    );
  }
}

/** Router-level errors (a route component that throws) get the same recoverable screen. */
export function RouteError() {
  return (
    <div role="alert" className="mx-auto max-w-md p-8 text-center">
      <h1 className="text-xl font-semibold text-ink">Something went wrong</h1>
      <p className="mt-2 text-sm text-ink-2">This page hit an unexpected error. The match keeps running.</p>
      <a href="/match/demo" className={buttonClass('primary', 'md', 'mt-5')}>
        Back to the live match
      </a>
    </div>
  );
}
