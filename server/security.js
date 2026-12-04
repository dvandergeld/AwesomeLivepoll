import crypto from 'node:crypto';
import { parseCookie } from 'cookie';
import { config } from './config.js';

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const randomId = (len = 12) => {
  const alphabet = 'abcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(len);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
};
export const randomDigits = (n) => Array.from({ length: n }, () => crypto.randomInt(10)).join('');

export const parseCookies = (header) => (header ? parseCookie(header) : {});

export function isSecureRequest(req) {
  if (config.cookieSecure === 'true') return true;
  if (config.cookieSecure === 'false') return false;
  return Boolean(req.secure);
}

export function cookieOptions(req, maxAgeMs) {
  return { httpOnly: true, sameSite: 'lax', secure: isSecureRequest(req), path: '/', maxAge: maxAgeMs };
}

/**
 * CSRF-bescherming: elke muterende API-call moet de custom header 'X-LivePoll' meesturen.
 * Browsers staan cross-origin custom headers alleen toe na een CORS-preflight, die wij niet beantwoorden.
 * Daarnaast controleren we de Origin-header (indien aanwezig) tegen de Host.
 */
export function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-livepoll') !== '1') return res.status(403).json({ error: 'csrf' });
  if (!sameOrigin(req.get('origin'), req.get('host'))) return res.status(403).json({ error: 'origin' });
  next();
}

export function sameOrigin(origin, host) {
  if (!origin) return true; // Niet-browser clients of same-origin GET's sturen soms geen Origin.
  try { return new URL(origin).host === host; } catch { return false; }
}

export const audienceCookie = (pid) => `lp_a_${pid}`;
