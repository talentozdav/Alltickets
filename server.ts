import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { apiRouter } from './src/server/routes.ts';
import cors from 'cors';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const isVercel = process.env.VERCEL === '1' || process.env.VERCEL === 'true';

app.set('trust proxy', 1);

// Same-origin API calls do not require permissive cross-origin access.
// Allow only explicitly configured frontend origins when cross-origin use is needed.
const allowedOrigins = (process.env.APP_URL || '')
  .split(',')
  .map(value => value.trim())
  .filter(Boolean);
const trustedHosts = new Set([
  'alltickets.store',
  'www.alltickets.store',
  'alltickets-smoky.vercel.app',
  'alltickets-trishalily76-4057.vercel.app',
  'alltickets-git-main-trishalily76-4057.vercel.app',
  'alltickets-git-security-disable-produc-a26c45-trishalily76-4057.vercel.app',
]);
app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    try {
      const hostname = new URL(origin).hostname.toLowerCase();
      if (trustedHosts.has(hostname)) return callback(null, true);
    } catch {
      // Reject malformed Origin headers.
    }
    return callback(new Error('Origin not allowed by AllTickets CORS policy'));
  },
  credentials: true,
}));

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  next();
});

// Preserve raw request bytes for any future signed webhook verification.
app.use(express.json({
  limit: '1mb',
  verify: (req: any, _res, buf) => {
    req.rawBody = buf;
  },
}));

app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'healthy',
    platform: 'AllTickets.store',
    runtime: isVercel ? 'vercel-functions' : 'node',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api', apiRouter);

// Vercel's Express runtime discovers this exported app from server.ts.
// The build script copies Vite's compiled SPA into public/ so it is served
// alongside this API from the same deployment and origin.
if (isVercel) {
  const publicDir = path.resolve(process.cwd(), 'public');
  app.use(express.static(publicDir, { index: false, maxAge: '1h' }));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });
} else if (process.env.NODE_ENV === 'production') {
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
} else {
  // Vite middleware is used only for local development; never initialized in Vercel.
  const startDevelopmentServer = async () => {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    const port = Number(process.env.PORT || 3000);
    app.listen(port, '0.0.0.0', () => {
      console.log(`AllTickets development server running on http://0.0.0.0:${port}`);
    });
  };
  startDevelopmentServer().catch(error => {
    console.error('Failed to start AllTickets development server:', error);
    process.exitCode = 1;
  });
}

export default app;
