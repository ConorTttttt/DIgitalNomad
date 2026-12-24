import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error?.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(readable) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        readable = `Cloud synchronisation error (${parsed.operationType || 'operation'}): ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error) {
    console.error('NomadHQ ErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F5F0] dark:bg-[#161513] flex items-center justify-center p-6">
          <div className="we-card max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-[#B45309] dark:text-[#F59E0B]">
              <AlertTriangle className="h-5 w-5 shrink-0" strokeWidth={1.5} />
              <h1 className="font-display text-lg font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                NomadHQ hit a snag
              </h1>
            </div>
            <p className="text-sm text-[#57534E] dark:text-[#A8A29E]">{this.state.message}</p>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              Your local-first data stored in this browser remains intact. Reloading restores your workspace safely.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="we-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
              Reload NomadHQ
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
