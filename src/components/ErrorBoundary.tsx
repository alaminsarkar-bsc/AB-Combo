import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
  detail: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', detail: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: 'Something unexpected happened while loading this screen. Please reload to continue.',
      detail: error?.message ? String(error.message).slice(0, 220) : '',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[HishabDesk Boundary]', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-semibold">Temporary Problem</h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {this.state.message}
            </p>
            {this.state.detail && (
              <p
                dir="ltr"
                className="text-xs font-mono text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-900/60 rounded-lg px-3 py-2 break-words"
              >
                {this.state.detail}
              </p>
            )}
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 dark:bg-blue-600 text-white text-sm font-medium rounded-lg hover:opacity-90 transition-opacity"
            >
              <RefreshCw className="w-4 h-4" />
              Reload HishabDesk
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
