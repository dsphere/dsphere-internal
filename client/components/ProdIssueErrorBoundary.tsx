/**
 * Error boundary that reports client errors to /api/prod-issue-automation/reports.
 * Also registers window.onerror and window.onunhandledrejection so event-handler
 * and async errors are reported (ErrorBoundary only catches render/lifecycle).
 */

import React, { Component, ErrorInfo, ReactNode } from 'react';
import { api } from '../services/api';
import { getModuleIdFromPathname } from '../utils/firstLevelMenuModules';

const DEBOUNCE_KEY = 'prod_issue_report_fingerprint';
const DEBOUNCE_MS = 60000;

function shouldReport(stack: string | undefined, message: string): boolean {
  const key = `${(stack || message).slice(0, 200)}`;
  try {
    const last = sessionStorage.getItem(DEBOUNCE_KEY);
    const now = Date.now();
    if (last) {
      const { key: lastKey, time } = JSON.parse(last);
      if (lastKey === key && now - time < DEBOUNCE_MS) return false;
    }
    sessionStorage.setItem(DEBOUNCE_KEY, JSON.stringify({ key, time: now }));
  } catch {
    // sessionStorage full or disabled
  }
  return true;
}

function reportToServer(payload: { message: string; stack?: string; url?: string; module?: string }): void {
  if (!shouldReport(payload.stack, payload.message)) return;
  api
    .reportProdIssue({
      source: 'client',
      message: payload.message,
      stack: payload.stack,
      url: payload.url ?? (typeof window !== 'undefined' ? window.location.href : ''),
      module: payload.module ?? (typeof window !== 'undefined' ? getModuleIdFromPathname(window.location.pathname) : undefined),
    })
    .catch((err) => {
      console.warn('[ProdIssue] report failed:', err);
    });
}

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ProdIssueErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  private onError = (event: ErrorEvent): void => {
    const message = event.message ?? String(event.error);
    const stack = event.error?.stack ?? event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : undefined;
    reportToServer({ message, stack });
  };

  private onUnhandledRejection = (event: PromiseRejectionEvent): void => {
    const message = event.reason instanceof Error ? event.reason.message : String(event.reason);
    const stack = event.reason instanceof Error ? event.reason.stack : undefined;
    reportToServer({ message, stack });
  };

  componentDidMount(): void {
    window.addEventListener('error', this.onError);
    window.addEventListener('unhandledrejection', this.onUnhandledRejection);
  }

  componentWillUnmount(): void {
    window.removeEventListener('error', this.onError);
    window.removeEventListener('unhandledrejection', this.onUnhandledRejection);
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    const stack = error.stack || errorInfo.componentStack || '';
    reportToServer({ message: error.message, stack });
  }

  render(): ReactNode {
    if (this.state.hasError && this.state.error) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div className="min-h-[200px] flex items-center justify-center p-6 bg-gray-50 rounded-lg border border-gray-200">
          <div className="text-center text-gray-700">
            <p className="font-medium">Something went wrong.</p>
            <p className="text-sm text-gray-500 mt-1">The error has been reported. Please refresh or try again.</p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ProdIssueErrorBoundary;
