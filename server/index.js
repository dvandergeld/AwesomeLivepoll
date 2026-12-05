import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import helmet from 'helmet';
import compression from 'compression';
import { config } from './config.js';
import { db } from './db.js';
import { csrfGuard, randomToken } from './security.js';
import { loadUser, ensureInitialAdmin, cleanupSessions } from './auth.js';
import { api, setupState } from './routes/api.js';
import { initRealtime } from './realtime.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(root, '../dist');

const app = express();
app.set('trust proxy', config.trustProxy);
app.disable('x-powered-by');

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:'],
      fontSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: false,
  // HSTS alleen sturen als de app daadwerkelijk via HTTPS draait (zie COOKIE_SECURE / reverse proxy).
  strictTransportSecurity: config.cookieSecure === 'true' ? { maxAge: 15552000 } : false,
  referrerPolicy: { policy: 'same-origin' },
}));
app.use((_req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
  next();
});
app.use(compression());

app.get('/healthz', (_req, res) => {
  try { db.prepare('SELECT 1').get(); res.json({ ok: true }); } catch { res.status(500).json({ ok: false }); }
});

app.use('/uploads', express.static(path.join(config.dataDir, 'uploads'), {
  immutable: true, maxAge: '365d', index: false, dotfiles: 'deny',
  setHeaders: (res) => res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; sandbox"),
}));
app.use('/uploads', (_req, res) => res.status(404).end());

app.use('/api', express.json({ limit: '200kb' }), loadUser, csrfGuard, (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
}, api);

// Frontend (gebouwd door Vite)
if (fs.existsSync(distDir)) {
  app.use('/assets', express.static(path.join(distDir, 'assets'), { immutable: true, maxAge: '365d' }));
  app.use(express.static(distDir, { index: false, maxAge: '1h' }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => res.send('Frontend niet gebouwd. Start "npm run dev" of "npm run build".'));
}

// Foutafhandeling: nooit stacktraces naar de client.
app.use((err, _req, res, _next) => {
  console.error(err);
  if (res.headersSent) return;
  res.status(err.status && err.status < 500 ? err.status : 500).json({ error: err.status === 400 ? 'bad_request' : 'server_error' });
});

const server = http.createServer(app);
initRealtime(server);

await ensureInitialAdmin();
if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0) {
  setupState.token = randomToken(9);
  console.log('\n========================================================');
  console.log(' AwesomeLivepoll is nog niet ingericht / not set up yet.');
  console.log(' Open de app in je browser en gebruik deze setup-code:');
  console.log(`   ${setupState.token}`);
  console.log(' (of zet ADMIN_EMAIL en ADMIN_PASSWORD als omgevingsvariabelen)');
  console.log('========================================================\n');
}
cleanupSessions();
setInterval(cleanupSessions, 3600_000).unref();

server.listen(config.port, () => console.log(`[livepoll] Luistert op poort ${config.port}`));

const shutdown = () => { server.close(); db.close(); process.exit(0); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
