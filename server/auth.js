import bcrypt from 'bcryptjs';
import { db, now, defaultLanguage } from './db.js';
import { config } from './config.js';
import { randomToken, sha256, parseCookies, cookieOptions } from './security.js';

export const SESSION_COOKIE = 'lp_session';
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 12);

export const hashPassword = (pw) => bcrypt.hash(pw, 12);

export async function verifyLogin(email, password) {
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).trim());
  // Altijd een bcrypt-vergelijking doen om timing-aanvallen (user enumeration) te voorkomen.
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  return ok && user ? user : null;
}

export function createSession(req, res, userId) {
  const token = randomToken();
  const maxAge = config.sessionDays * 86400_000;
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .run(sha256(token), userId, now() + maxAge, now());
  res.cookie(SESSION_COOKIE, token, cookieOptions(req, maxAge));
}

export function destroySession(req, res) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

export function userFromCookieHeader(cookieHeader) {
  const token = parseCookies(cookieHeader)[SESSION_COOKIE];
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.id, u.email, u.name, u.role, u.locale, u.avatar, u.job_title, u.must_change_password, s.expires_at FROM sessions s
    JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`).get(sha256(token));
  if (!row || row.expires_at < now()) return null;
  delete row.expires_at;
  return row;
}

export function loadUser(req, _res, next) {
  req.user = userFromCookieHeader(req.headers.cookie);
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'unauthorized' });
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'unauthorized' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  next();
}

export const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, locale: u.locale, avatar: u.avatar || null, jobTitle: u.job_title || '', mustChangePassword: Boolean(u.must_change_password) });

export function cleanupSessions() {
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now());
}

export async function ensureInitialAdmin() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (count > 0 || !config.adminEmail || !config.adminPassword) return;
  // Het wachtwoord staat leesbaar in de omgeving (.env): bij de eerste login moet het gewijzigd worden.
  db.prepare('INSERT INTO users (email, name, password_hash, role, locale, created_at, must_change_password) VALUES (?, ?, ?, ?, ?, ?, 1)')
    .run(config.adminEmail, config.adminName, await hashPassword(config.adminPassword), 'admin', defaultLanguage(), now());
  console.log(`[livepoll] Beheerder aangemaakt: ${config.adminEmail}`);
}
