import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : 'An unexpected rendering error occurred.';
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[RecallDSA] Uncaught render error:', error, info);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: null });
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-4">
        <div
          role="alert"
          className="surface w-full max-w-[460px] p-5 border-[var(--sem-red-border)]"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 shrink-0 text-[var(--sem-red-text)]">
              <AlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Something went wrong
              </h1>
              <p className="mt-1 text-[13px] text-[var(--text-secondary)] leading-[1.5]">
                Your local IndexedDB data is safe. Reload the app to recover cleanly.
              </p>
              {this.state.errorMessage ? (
                <p className="mt-2.5 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--sem-red-text)] break-words">
                  {this.state.errorMessage}
                </p>
              ) : null}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={this.handleReload}
                  className="btn btn-primary btn-sm"
                >
                  <RotateCcw size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>Reload app</span>
                </button>
                <button
                  type="button"
                  onClick={this.handleReset}
                  className="btn btn-sm"
                >
                  Try again
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
