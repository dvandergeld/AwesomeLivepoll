import path from 'node:path';

const env = process.env;
export const config = {
  port: Number(env.PORT || 3000),
  dataDir: path.resolve(env.DATA_DIR || './data'),
  // 'auto' = Secure-cookies wanneer het verzoek via HTTPS binnenkomt (ook achter een reverse proxy).
  cookieSecure: (env.COOKIE_SECURE || 'auto').toLowerCase(),
  // Aantal reverse proxies vóór de app (bijv. Traefik/Nginx). Nodig voor correcte IP's bij rate limiting.
  trustProxy: env.TRUST_PROXY !== undefined ? (/^\d+$/.test(env.TRUST_PROXY) ? Number(env.TRUST_PROXY) : env.TRUST_PROXY) : 'loopback',
  adminEmail: env.ADMIN_EMAIL || '',
  adminPassword: env.ADMIN_PASSWORD || '',
  adminName: env.ADMIN_NAME || 'Admin',
  sessionDays: Number(env.SESSION_DAYS || 14),
  maxUploadMb: Number(env.MAX_UPLOAD_MB || 8),
  isProd: env.NODE_ENV === 'production',
};
