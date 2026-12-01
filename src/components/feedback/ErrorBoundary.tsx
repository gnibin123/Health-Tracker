import { Component, type ReactNode } from 'react';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-md p-6 pt-20 text-center">
        <h1 className="text-xl font-bold">Something went wrong on this screen</h1>
        <p className="mt-2 text-sm text-muted">Your data is stored safely on this device. Reload to try again — if it keeps happening, export a backup from More → Data.</p>
        <pre className="mt-4 overflow-auto rounded-xl bg-surface p-3 text-left text-xs text-faint">{this.state.error.message}</pre>
        <div className="mt-6 flex justify-center gap-3">
          <button type="button" className="min-h-11 rounded-xl bg-lime px-4 font-semibold text-lime-ink" onClick={() => location.reload()}>
            Reload
          </button>
          <button type="button" className="min-h-11 rounded-xl bg-raised px-4" onClick={() => this.setState({ error: undefined })}>
            Try again
          </button>
        </div>
      </div>
    );
  }
}
