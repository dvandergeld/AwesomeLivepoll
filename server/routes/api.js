import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { db, now, getSetting, setSetting, parseJson, defaultLanguage } from '../db.js';
import { versionInfo } from '../version.js';
import { config } from '../config.js';
import { randomId, randomToken, sha256, parseCookies, cookieOptions, audienceCookie } from '../security.js';
import {
  verifyLogin, createSession, destroySession, requireAuth, requireAdmin, hashPassword, publicUser,
} from '../auth.js';
import * as M from '../model.js';
import { DEFAULT_THEME_ID } from '../../shared/themes.js';
import { SLIDE_TYPES } from '../../shared/slides.js';
import { live } from '../realtime.js';

export const api = express.Router();

const limiter = (windowMin, limit, extra = {}) => rateLimit({
  windowMs: windowMin * 60_000, limit, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'rate_limited' }, ...extra,
});
// Alleen mislukte pogingen tellen: op een event delen veel deelnemers vaak één publiek (wifi-)IP-adres.
const loginLimiter = limiter(15, 10, { skipSuccessfulRequests: true });
const joinLimiter = limiter(5, 60, { skipSuccessfulRequests: true });
const setupLimiter = limiter(15, 10);

// Hulpje voor async route handlers + zod-fouten.
const h = (fn) => async (req, res, next) => {
  try { await fn(req, res, next); } catch (e) {
    if (e instanceof z.ZodError) return res.status(400).json({ error: 'validation', details: e.issues.map((i) => i.path.join('.')) });
    if (e.message === 'invalid_slide') return res.status(400).json({ error: 'validation', details: e.details });
    next(e);
  }
};

const password = z.string().min(10).max(200);
const email = z.string().trim().email().max(200);
const name = z.string().trim().min(1).max(80);
const locale = z.enum(['nl', 'en']);
const uploadUrl = z.string().regex(/^\/uploads\/[a-z0-9]+\.(png|jpe?g|gif|webp)$/);

/* ---------- Setup (eerste beheerder) ---------- */
export const setupState = { token: null };
const userCount = () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n;

api.get('/setup', (_req, res) => res.json({ needsSetup: userCount() === 0 }));
api.post('/setup', setupLimiter, h(async (req, res) => {
  if (userCount() > 0) return res.status(409).json({ error: 'already_setup' });
  const body = z.object({ token: z.string(), name, email, password }).parse(req.body);
  if (!setupState.token || sha256(body.token.trim()) !== sha256(setupState.token)) return res.status(403).json({ error: 'bad_token' });
  const info = db.prepare('INSERT INTO users (email, name, password_hash, role, locale, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(body.email, body.name, await hashPassword(body.password), 'admin', defaultLanguage(), now());
  setupState.token = null;
  createSession(req, res, info.lastInsertRowid);
  res.json({ ok: true });
}));

/* ---------- Authenticatie ---------- */
api.post('/auth/login', loginLimiter, h(async (req, res) => {
  const body = z.object({ email: z.string().max(200), password: z.string().max(200) }).parse(req.body);
  const user = await verifyLogin(body.email, body.password);
  if (!user) return res.status(401).json({ error: 'bad_credentials' });
  createSession(req, res, user.id);
  res.json({ user: publicUser(user) });
}));
api.post('/auth/logout', (req, res) => { destroySession(req, res); res.json({ ok: true }); });
api.get('/auth/me', (req, res) => res.json({ user: req.user ? publicUser(req.user) : null }));

api.patch('/me', requireAuth, h(async (req, res) => {
  const body = z.object({
    name: name.optional(), locale: locale.optional(),
    jobTitle: z.string().trim().max(80).optional(), avatar: uploadUrl.nullable().optional(),
  }).parse(req.body);
  if (body.name) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(body.name, req.user.id);
  if (body.locale) db.prepare('UPDATE users SET locale = ? WHERE id = ?').run(body.locale, req.user.id);
  if (body.jobTitle !== undefined) db.prepare('UPDATE users SET job_title = ? WHERE id = ?').run(body.jobTitle, req.user.id);
  if (body.avatar !== undefined) db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(body.avatar, req.user.id);
  if (body.jobTitle !== undefined || body.avatar !== undefined || body.name) live.userChanged(req.user.id);
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)) });
}));

api.post('/me/password', requireAuth, loginLimiter, h(async (req, res) => {
  const body = z.object({ current: z.string().max(200), next: password }).parse(req.body);
  const ok = await verifyLogin(req.user.email, body.current);
  if (!ok) return res.status(400).json({ error: 'bad_password' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(body.next), req.user.id);
  // Alle andere sessies beëindigen en een nieuwe starten.
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.user.id);
  createSession(req, res, req.user.id);
  res.json({ ok: true });
}));

/* ---------- Gebruikersbeheer (admin) ---------- */
api.get('/users', requireAdmin, (_req, res) => {
  res.json({ users: db.prepare('SELECT id, email, name, role, locale, avatar, job_title AS jobTitle, created_at AS createdAt FROM users ORDER BY created_at').all() });
});
// Lijst van mogelijke presentatoren (voor het welkomstscherm), voor alle ingelogde gebruikers.
api.get('/presenters', requireAuth, (_req, res) => {
  res.json({ presenters: db.prepare('SELECT id, name, avatar, job_title AS jobTitle FROM users ORDER BY name').all() });
});
api.post('/users', requireAdmin, h(async (req, res) => {
  const body = z.object({ email, name, role: z.enum(['admin', 'presenter']), password }).parse(req.body);
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(body.email)) return res.status(409).json({ error: 'email_taken' });
  db.prepare('INSERT INTO users (email, name, password_hash, role, locale, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(body.email, body.name, await hashPassword(body.password), body.role, defaultLanguage(), now());
  res.json({ ok: true });
}));
api.patch('/users/:id', requireAdmin, h(async (req, res) => {
  const id = Number(req.params.id);
  const body = z.object({ role: z.enum(['admin', 'presenter']).optional(), password: password.optional(), name: name.optional() }).parse(req.body);
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!target) return res.status(404).json({ error: 'not_found' });
  if (body.role && id === req.user.id && body.role !== 'admin') return res.status(400).json({ error: 'cannot_demote_self' });
  if (body.role) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(body.role, id);
  if (body.name) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(body.name, id);
  if (body.password) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(body.password), id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }
  res.json({ ok: true });
}));
api.delete('/users/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: 'cannot_delete_self' });
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({ ok: true });
});

/* ---------- Instellingen ---------- */
const publicSettings = () => ({
  appName: getSetting('appName', 'AwesomeLivepoll'),
  appLogo: getSetting('appLogo', null),
  defaultLanguage: defaultLanguage(),
  defaultThemeId: getSetting('defaultThemeId', DEFAULT_THEME_ID),
  // PUBLIC_URL uit de omgeving gaat voor; dan is het veld in de beheeromgeving vergrendeld.
  publicUrl: config.publicUrl || getSetting('publicUrl', ''),
  publicUrlFromEnv: Boolean(config.publicUrl),
});
api.get('/settings', (req, res) => res.json({ ...publicSettings(), ...(req.user ? { version: versionInfo } : {}) }));
api.patch('/settings', requireAdmin, h(async (req, res) => {
  const body = z.object({
    appName: z.string().trim().min(1).max(40).optional(),
    appLogo: uploadUrl.nullable().optional(),
    defaultLanguage: locale.optional(),
    defaultThemeId: z.string().max(40).optional(),
    publicUrl: z.union([z.literal(''), z.string().url().max(200).refine((u) => /^https?:\/\//.test(u))]).optional(),
  }).parse(req.body);
  if (config.publicUrl) delete body.publicUrl;
  for (const [k, v] of Object.entries(body)) setSetting(k, k === 'publicUrl' ? v.replace(/\/+$/, '') : v);
  res.json({ ...publicSettings(), version: versionInfo });
}));

/* ---------- Thema's ---------- */
api.get('/themes', requireAuth, (_req, res) => res.json({ themes: M.listThemes() }));
api.post('/themes', requireAuth, h(async (req, res) => {
  const cfg = M.validateTheme(req.body);
  const id = `t_${randomId(10)}`;
  db.prepare('INSERT INTO themes (id, owner_id, config, created_at) VALUES (?, ?, ?, ?)').run(id, req.user.id, JSON.stringify(cfg), now());
  res.json({ theme: M.getTheme(id) });
}));
const ownTheme = (req, res) => {
  const row = db.prepare('SELECT * FROM themes WHERE id = ?').get(req.params.id);
  if (!row) { res.status(404).json({ error: 'not_found' }); return null; }
  if (req.user.role !== 'admin' && row.owner_id !== req.user.id) { res.status(403).json({ error: 'forbidden' }); return null; }
  return row;
};
api.put('/themes/:id', requireAuth, h(async (req, res) => {
  if (!ownTheme(req, res)) return;
  const cfg = M.validateTheme(req.body);
  db.prepare('UPDATE themes SET config = ? WHERE id = ?').run(JSON.stringify(cfg), req.params.id);
  live.themeChanged(req.params.id);
  res.json({ theme: M.getTheme(req.params.id) });
}));
api.delete('/themes/:id', requireAuth, (req, res) => {
  if (!ownTheme(req, res)) return;
  const fallback = getSetting('defaultThemeId', DEFAULT_THEME_ID) === req.params.id ? DEFAULT_THEME_ID : getSetting('defaultThemeId', DEFAULT_THEME_ID);
  db.transaction(() => {
    db.prepare('UPDATE presentations SET theme_id = ? WHERE theme_id = ?').run(fallback, req.params.id);
    db.prepare('DELETE FROM themes WHERE id = ?').run(req.params.id);
    if (getSetting('defaultThemeId') === req.params.id) setSetting('defaultThemeId', DEFAULT_THEME_ID);
  })();
  res.json({ ok: true });
});

/* ---------- Uploads ---------- */
const MAGIC = [
  { ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'gif', test: (b) => b.subarray(0, 4).toString('ascii') === 'GIF8' },
  { ext: 'webp', test: (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' },
];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 } });
const uploadLimiter = limiter(10, 60);
api.post('/uploads', requireAuth, uploadLimiter, (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'too_large' : 'upload_failed' });
    if (!req.file) return res.status(400).json({ error: 'no_file' });
    // Bestandstype bepalen op basis van de inhoud (magic bytes), niet op extensie of opgegeven MIME-type.
    const kind = MAGIC.find((m) => m.test(req.file.buffer));
    if (!kind) return res.status(400).json({ error: 'bad_type' });
    const file = `${randomId(20)}.${kind.ext}`;
    fs.writeFile(path.join(config.dataDir, 'uploads', file), req.file.buffer, { flag: 'wx' }, (e) => {
      if (e) return next(e);
      res.json({ url: `/uploads/${file}` });
    });
  });
});

/* ---------- Presentaties ---------- */
function loadPres(req, res) {
  const pres = M.getPresentation(req.params.id);
  if (!pres || !M.canAccess(req.user, pres)) { res.status(404).json({ error: 'not_found' }); return null; }
  return pres;
}

api.get('/presentations', requireAuth, (req, res) => res.json({ presentations: M.listPresentations(req.user) }));
api.post('/presentations', requireAuth, h(async (req, res) => {
  const { title } = z.object({ title: z.string().trim().min(1).max(120) }).parse(req.body);
  res.json({ id: M.createPresentation(req.user, title) });
}));
api.get('/presentations/:id', requireAuth, (req, res) => {
  const pres = loadPres(req, res); if (!pres) return;
  res.json({ presentation: M.withPresenter(pres), slides: M.getSlides(pres.id), theme: M.getTheme(pres.themeId) });
});
api.patch('/presentations/:id', requireAuth, h(async (req, res) => {
  const pres = loadPres(req, res); if (!pres) return;
  const body = z.object({
    title: z.string().trim().min(1).max(120).optional(),
    themeId: z.string().max(40).optional(),
    language: locale.optional(),
    settings: M.presentationSettingsSchema.partial().optional(),
  }).parse(req.body);
  if (body.themeId && !M.listThemes().some((t) => t.id === body.themeId)) return res.status(400).json({ error: 'bad_theme' });
  db.prepare(`UPDATE presentations SET title = COALESCE(?, title), theme_id = COALESCE(?, theme_id), language = COALESCE(?, language),
    settings = ?, updated_at = ? WHERE id = ?`).run(body.title ?? null, body.themeId ?? null, body.language ?? null,
    JSON.stringify({ ...pres.settings, ...(body.settings || {}) }), now(), pres.id);
  live.presentationChanged(pres.id);
  const updated = M.getPresentation(pres.id);
  res.json({ presentation: M.withPresenter(updated), theme: M.getTheme(updated.themeId) });
}));
api.delete('/presentations/:id', requireAuth, (req, res) => {
  const pres = loadPres(req, res); if (!pres) return;
  live.close(pres.id);
  db.prepare('DELETE FROM presentations WHERE id = ?').run(pres.id);
  res.json({ ok: true });
});
api.post('/presentations/:id/duplicate', requireAuth, (req, res) => {
  const pres = loadPres(req, res); if (!pres) return;
  res.json({ id: M.duplicatePresentation(pres, req.user) });
});
api.post('/presentations/:id/code', requireAuth, (req, res) => {
  const pres = loadPres(req, res); if (!pres) return;
  const code = M.uniqueJoinCode();
  db.prepare('UPDATE presentations SET join_code = ? WHERE id = ?').run(code, pres.id);
  live.presentationChanged(pres.id);
  res.json({ joinCode: code });
});

/* ---------- Slides ---------- */
api.post('/presentations/:id/slides', requireAuth, h(async (req, res) => {
  const pres = loadPres(req, res); if (!pres) return;
  const body = z.object({ type: z.enum(SLIDE_TYPES), afterId: z.string().max(40).nullable().optional() }).parse(req.body);
  if (M.getSlides(pres.id).length >= 100) return res.status(400).json({ error: 'too_many_slides' });
  const id = M.insertSlide(pres.id, body.type, body.afterId, pres.language);
  M.touch(pres.id);
  live.presentationChanged(pres.id);
  res.json({ slide: M.getSlide(id), slides: M.getSlides(pres.id) });
}));
api.put('/presentations/:id/slides/order', requireAuth, h(async (req, res) => {
  const pres = loadPres(req, res); if (!pres) return;
  const { ids } = z.object({ ids: z.array(z.string().max(40)).max(100) }).parse(req.body);
  try { M.reorderSlides(pres.id, ids); } catch { return res.status(400).json({ error: 'invalid_order' }); }
  M.touch(pres.id);
  live.presentationChanged(pres.id);
  res.json({ slides: M.getSlides(pres.id) });
}));

function loadSlide(req, res) {
  const slide = M.getSlide(req.params.slideId);
  const pres = slide && M.getPresentation(slide.presentationId);
  if (!slide || !M.canAccess(req.user, pres)) { res.status(404).json({ error: 'not_found' }); return null; }
  return slide;
}
api.put('/slides/:slideId', requireAuth, h(async (req, res) => {
  const slide = loadSlide(req, res); if (!slide) return;
  const body = z.object({ type: z.enum(SLIDE_TYPES).optional(), data: z.record(z.string(), z.any()) }).parse(req.body);
  const type = body.type || slide.type;
  const data = M.validateSlideData(type, body.data);
  db.prepare('UPDATE slides SET type = ?, data = ? WHERE id = ?').run(type, JSON.stringify(data), slide.id);
  if (type !== slide.type) db.prepare('DELETE FROM responses WHERE slide_id = ?').run(slide.id);
  M.touch(slide.presentationId);
  live.slideChanged(slide.presentationId, slide.id);
  res.json({ slide: M.getSlide(slide.id) });
}));
api.post('/slides/:slideId/duplicate', requireAuth, (req, res) => {
  const slide = loadSlide(req, res); if (!slide) return;
  const id = M.insertSlide(slide.presentationId, slide.type, slide.id, 'nl', slide.data);
  M.touch(slide.presentationId);
  live.presentationChanged(slide.presentationId);
  res.json({ slide: M.getSlide(id), slides: M.getSlides(slide.presentationId) });
});
api.delete('/slides/:slideId', requireAuth, (req, res) => {
  const slide = loadSlide(req, res); if (!slide) return;
  if (M.getSlides(slide.presentationId).length <= 1) return res.status(400).json({ error: 'last_slide' });
  M.deleteSlide(slide);
  M.touch(slide.presentationId);
  live.presentationChanged(slide.presentationId);
  res.json({ slides: M.getSlides(slide.presentationId) });
});

/* ---------- Resultaten ---------- */
api.get('/presentations/:id/results', requireAuth, (req, res) => {
  const pres = loadPres(req, res); if (!pres) return;
  const results = Object.fromEntries(M.getSlides(pres.id).map((s) => [s.id, M.computeResults(s, { includeAll: true })]));
  const participants = db.prepare('SELECT COUNT(*) AS n FROM participants WHERE presentation_id = ?').get(pres.id).n;
  res.json({ results, participants });
});
api.delete('/presentations/:id/results', requireAuth, (req, res) => {
  const pres = loadPres(req, res); if (!pres) return;
  db.prepare('DELETE FROM responses WHERE slide_id IN (SELECT id FROM slides WHERE presentation_id = ?)').run(pres.id);
  live.resultsReset(pres.id);
  res.json({ ok: true });
});
api.get('/presentations/:id/export.csv', requireAuth, (req, res) => {
  const pres = loadPres(req, res); if (!pres) return;
  const esc = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // CSV-injectie in spreadsheets voorkomen
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines = [['slide', 'type', 'question', 'participant', 'answer', 'status', 'time'].map(esc).join(',')];
  M.getSlides(pres.id).forEach((s, i) => {
    const rows = db.prepare('SELECT participant_id, value, status, created_at FROM responses WHERE slide_id = ? ORDER BY created_at').all(s.id);
    for (const r of rows) {
      const v = parseJson(r.value, {});
      let answer = '';
      if (s.type === 'multiple_choice') answer = (v.choices || []).map((c) => s.data.options.find((o) => o.id === c)?.label || c).join(' | ');
      else if (s.type === 'wordcloud') answer = (v.words || []).join(' | ');
      else if (s.type === 'open') answer = v.name ? `${v.text} — ${v.name}` : v.text;
      else if (s.type === 'scale') answer = s.data.statements.map((st) => `${st.label}: ${v.ratings?.[st.id] ?? '-'}`).join(' | ');
      lines.push([i + 1, s.type, s.data.title, r.participant_id, answer, r.status, new Date(r.created_at).toISOString()].map(esc).join(','));
    }
  });
  const fname = pres.title.replace(/[^a-z0-9-_ ]/gi, '').trim().replace(/\s+/g, '-') || 'resultaten';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${fname}.csv"`);
  res.send('﻿' + lines.join('\r\n'));
});

/* ---------- Deelnemers ---------- */

api.post('/join', joinLimiter, h(async (req, res) => {
  const { code } = z.object({ code: z.string().max(20) }).parse(req.body);
  const clean = code.replace(/\D/g, '');
  const row = clean.length === 6 && db.prepare('SELECT id FROM presentations WHERE join_code = ?').get(clean);
  if (!row) return res.status(404).json({ error: 'bad_code' });
  const cookieName = audienceCookie(row.id);
  const existing = parseCookies(req.headers.cookie)[cookieName];
  if (!existing || !db.prepare('SELECT 1 FROM participants WHERE token_hash = ? AND presentation_id = ?').get(sha256(existing), row.id)) {
    const token = randomToken();
    db.prepare('INSERT INTO participants (presentation_id, token_hash, created_at) VALUES (?, ?, ?)').run(row.id, sha256(token), now());
    res.cookie(cookieName, token, cookieOptions(req, 30 * 86400_000));
  }
  res.json({ presentationId: row.id });
}));

api.use((_req, res) => res.status(404).json({ error: 'not_found' }));
