import { createRoot } from 'react-dom/client';
import { useEffect } from 'react';
import App from './App.tsx';
import './index.css';
import { AppErrorBoundary } from './components/AppErrorBoundary';

type ClientErrorPayload = { kind: string; message: string; stack?: string };

const reportClientError = (payload: ClientErrorPayload) => {
  const body = JSON.stringify({
    kind: String(payload.kind || 'unknown').slice(0, 40),
    message: String(payload.message || 'Unknown client error').slice(0, 500),
    stack: String(payload.stack || '').slice(0, 1800),
  });
  fetch('/api/client-errors', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => undefined);
};

window.addEventListener('error', (event) => {
  reportClientError({
    kind: 'window-error',
    message: event.message || 'Uncaught browser error',
    stack: event.error instanceof Error ? event.error.stack : '',
  });
});

window.addEventListener('unhandledrejection', (event) => {
  reportClientError({
    kind: 'unhandled-rejection',
    message: event.reason instanceof Error ? event.reason.message : String(event.reason),
    stack: event.reason instanceof Error ? event.reason.stack : '',
  });
});

// Readiness is set only after React has committed the first UI, not merely
// after createRoot().render() has been scheduled.
function StartupReady() {
  useEffect(() => {
    document.documentElement.setAttribute('data-alltickets-ready', 'true');
    document.getElementById('startup-recovery')?.setAttribute('hidden', '');
  }, []);
  return null;
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  reportClientError({ kind: 'startup', message: 'AllTickets root element is missing.' });
  throw new Error('AllTickets root element is missing.');
}

createRoot(rootElement).render(
  <AppErrorBoundary>
    <>
      <App />
      <StartupReady />
    </>
  </AppErrorBoundary>
);
