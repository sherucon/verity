"use client";

import { Component, ErrorInfo, ReactNode } from "react";
import Link from "next/link";
import { FileTextIcon } from "./icons";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="flex min-h-dvh items-center justify-center bg-bg p-4 text-text-main">
          <div className="w-full max-w-md rounded-card border border-border bg-surface-elevated p-8 text-center shadow-modal">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-danger/30 bg-danger/10 text-danger">
              <FileTextIcon size={24} />
            </div>
            <h2 className="mb-2 text-lg font-semibold text-text-main">
              Something went wrong
            </h2>
            <p className="mb-6 text-body text-text-secondary">
              An unexpected error occurred in the workspace. Your local sessions
              are still stored in this browser.
            </p>
            <div className="flex flex-col justify-center gap-2 sm:flex-row">
              <Link
                href="/new"
                className="inline-flex items-center justify-center rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-strong"
              >
                Back to new chat
              </Link>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center justify-center rounded-xl border border-border bg-surface-elevated px-5 py-2.5 text-sm font-medium text-text-main transition-colors hover:bg-hover cursor-pointer"
              >
                Reload
              </button>
            </div>
            {process.env.NODE_ENV === "development" && this.state.error && (
              <details className="mt-4 text-left">
                <summary className="cursor-pointer text-sm text-text-muted">
                  Error details (development)
                </summary>
                <pre className="mt-2 overflow-x-auto rounded-lg border border-border bg-bg p-2 text-xs text-danger">
                  {this.state.error.toString()}
                </pre>
              </details>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
