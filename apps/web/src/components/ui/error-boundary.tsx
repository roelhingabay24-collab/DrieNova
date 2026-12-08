import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import { Component, useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';

interface ErrorBoundaryState {
  hasError: boolean;
}

/** Top-level resilience boundary: catches unexpected render errors without leaking stack details. */
export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg p-6 text-ink">
        <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-center shadow-xl">
          <span aria-hidden className="mx-auto flex size-12 items-center justify-center rounded-xl border border-short/30 bg-short-soft text-short">
            <AlertTriangle className="size-6" />
          </span>
          <h1 className="mt-4 text-xl font-semibold">Something went wrong</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            This view hit an unexpected error. Reload the page to continue, or return to the start.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button onClick={() => window.location.reload()}>
              <RefreshCw aria-hidden className="size-4" /> Reload page
            </Button>
            <Button variant="secondary" onClick={() => { window.location.assign('/'); }}>
              Go home
            </Button>
          </div>
        </div>
      </div>
    );
  }
}

/** Route-level fallback used by React Router `errorElement`. */
export function RouteErrorFallback() {
  return (
    <div className="flex min-h-[60dvh] items-center justify-center p-6 text-ink">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-center">
        <span aria-hidden className="mx-auto flex size-11 items-center justify-center rounded-xl border border-short/30 bg-short-soft text-short">
          <AlertTriangle className="size-5" />
        </span>
        <h1 className="mt-4 text-lg font-semibold">This page could not be opened</h1>
        <p className="mt-1.5 text-sm text-muted">Reload to try again. If an update was just deployed, reloading fetches the latest version.</p>
        <div className="mt-5 flex justify-center gap-2">
          <Button size="sm" onClick={() => window.location.reload()}>
            <RefreshCw aria-hidden className="size-4" /> Reload
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Non-shifting offline indicator: appears only when the browser reports offline state. */
export function OfflineBanner() {
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  useEffect(() => {
    const onOffline = () => setOffline(true);
    const onOnline = () => setOffline(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  if (!offline) return null;
  return (
    <div role="status" aria-live="polite"
      className="motion-toast fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-warn/40 bg-surface px-4 py-2 text-xs font-medium text-warn shadow-lg">
      <WifiOff aria-hidden className="size-3.5 shrink-0" />
      You are offline. Changes resume when you reconnect.
    </div>
  );
}
