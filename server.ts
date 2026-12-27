import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { apiRouter } from './src/server/routes.js';
import { handleResendWebhook } from './src/server/resendWebhook.js';
import cors from 'cors';
import { renderSeoLandingPage } from './src/server/seo.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const isProd = process.env.NODE_ENV === 'production';

app.use(cors({ origin: true, credentials: true }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// SPA document responses must not be cached on extensionless routes either.
// This prevents a browser from reusing stale HTML that points to old bundles.
app.use((req, res, next) => {
  if (
    isProd &&
    req.method === 'GET' &&
    !req.path.startsWith('/api/') &&
    (req.path === '/' || req.path === '/index.html' || path.extname(req.path) === '')
  ) {
    res.setHeader('Cache-Control', 'no-store, max-age=0, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  next();
});

app.use(express.json({
  limit: '1mb',
  verify: (req: any, _res, buf) => { req.rawBody = buf; },
}));

// Public provider callback: signature-verified independently of customer/admin sessions.
app.post('/api/webhooks/resend', handleResendWebhook);
app.use('/api', apiRouter);

app.get('/health', (_req, res) => {
  res.json({ status: 'healthy', platform: 'AllTickets.store', timestamp: new Date().toISOString() });
});

// Public, server-rendered SEO landing pages. These return meaningful HTML to
// crawlers and users without requiring the React application to boot first.
app.get([
  '/concert-tickets',
  '/event-tickets',
  '/movie-tickets',
  '/vip-experiences',
  '/celebrity-vip',
  '/sports-tickets',
  '/festival-tickets',
  '/theatre-tickets',
], (req, res, next) => {
  const slug = req.path.split('/').filter(Boolean)[0] || '';
  const html = renderSeoLandingPage(slug);
  if (!html) return next();
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400');
  res.type('html').send(html);
});

if (isProd) {
  const distPath = path.resolve(__dirname, 'dist');
  // index: false ensures `/` falls through to app.get('*') with strict no-store headers.
  app.use(express.static(distPath, { index: false }));
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0, must-revalidate');
    res.sendFile(path.resolve(distPath, 'index.html'));
  });
} else {
  // Vite is loaded only in local development; it is not a production runtime dependency.
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AllTickets development server running on http://0.0.0.0:${PORT}`);
  });
}

// Vercel invokes the exported Express app as a serverless function.
export default app;
