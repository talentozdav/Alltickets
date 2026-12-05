import React from 'react';

interface Props { children: React.ReactNode }
interface State { hasError: boolean }

export class AppErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('AllTickets application render failure:', error, info.componentStack);
    // React catches render failures before the global window error listener sees them.
    // Report a bounded diagnostic so production failures can be identified without
    // sending user data, cookies, request bodies, or full URLs.
    const payload = {
      kind: 'react-render',
      message: String(error?.message || 'React render failure').slice(0, 500),
      stack: [String(error?.stack || ''), String(info?.componentStack || '')].join('\n').slice(0, 1800),
    };
    fetch('/api/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => undefined);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen flex items-center justify-center bg-slate-50 px-6 py-16 text-slate-900">
          <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-600">AllTickets.store</p>
            <h1 className="mt-4 text-2xl font-bold">We’re restoring your experience</h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">The page encountered a temporary display problem. Your account and ticket information have not been changed. Please reload the page.</p>
            <button onClick={() => { const next = new URL(window.location.href); next.searchParams.set('_refresh', String(Date.now())); window.location.replace(next.toString()); }} className="mt-6 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700">Reload AllTickets</button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}
