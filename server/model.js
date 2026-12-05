import { z } from 'zod';
import { db, now, parseJson } from './db.js';
import { randomId, randomDigits } from './security.js';
import { BUILTIN_THEMES, DEFAULT_THEME_ID, FONTS } from '../shared/themes.js';
import { SLIDE_TYPES, LIMITS, defaultSlideData, isQuestion } from '../shared/slides.js';
import { getSetting, defaultLanguage } from './db.js';

/* ---------- Validatie ---------- */
const uploadUrl = z.string().regex(/^\/uploads\/[a-z0-9]+\.(png|jpe?g|gif|webp)$/);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const text = (max) => z.string().max(max).transform((s) => s.replace(/\u0000/g, ''));
const item = z.object({ id: z.string().regex(/^[a-z0-9]{1,16}$/), label: text(LIMITS.optionLabel) });

const common = {
  title: text(LIMITS.title),
  description: text(LIMITS.description),
  image: z.object({ url: uploadUrl, layout: z.enum(['right', 'left', 'background', 'top']) }).nullable(),
  timer: z.number().int().min(0).max(3600),
  timerAutoStart: z.boolean(),
  resultsMode: z.enum(['live', 'after_timer', 'manual']),
  allowChange: z.boolean(),
  showResultsOnPhones: z.boolean(),
  notes: text(2000),
};

const schemas = {
  welcome: z.object({ ...common, showQr: z.boolean() }),
  content: z.object({ ...common, layout: z.enum(['center', 'left', 'quote', 'bignumber']) }),
  multiple_choice: z.object({
    ...common,
    options: z.array(item).min(1).max(LIMITS.options),
    chart: z.enum(['bars', 'columns', 'donut', 'pie']),
    multiple: z.boolean(),
    maxChoices: z.number().int().min(1).max(LIMITS.options),
    showPercent: z.boolean(),
    correct: z.array(z.string()).max(LIMITS.options),
  }),
  wordcloud: z.object({ ...common, maxWords: z.number().int().min(1).max(5), maxLength: z.number().int().min(3).max(LIMITS.word) }),
  open: z.object({
    ...common,
    maxLength: z.number().int().min(10).max(LIMITS.openText),
    moderation: z.boolean(),
    display: z.enum(['cards', 'spotlight', 'list']),
    askName: z.enum(['off', 'optional', 'required']),
    showNames: z.boolean(),
  }),
  scale: z.object({
    ...common,
    statements: z.array(item).min(1).max(LIMITS.statements),
    min: z.number().int().min(0).max(1),
    max: z.number().int().min(3).max(10),
    minLabel: text(60),
    maxLabel: text(60),
  }),
};

export function validateSlideData(type, data) {
  const merged = { ...defaultSlideData(type), ...(data || {}) };
  const r = schemas[type].safeParse(merged);
  if (!r.success) {
    const err = new Error('invalid_slide');
    err.details = r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw err;
  }
  return r.data;
}

const themeSchema = z.object({
  name: text(60).refine((s) => s.trim().length > 0),
  font: z.enum(Object.keys(FONTS)),
  bg: hex, bg2: hex, text: hex, accent: hex,
  chart: z.array(hex).min(3).max(8),
  bgImage: uploadUrl.nullable().optional(),
  logo: uploadUrl.nullable().optional(),
});
export const validateTheme = (data) => themeSchema.parse(data);

export const presentationSettingsSchema = z.object({
  reactions: z.boolean(),
  audienceSeesResults: z.boolean(),
  showJoinBar: z.boolean(),
  progressBar: z.boolean(),
  showPresenter: z.boolean(),
  presenterId: z.number().int().positive().nullable(),
  showParticipantCount: z.boolean(),
});
export const DEFAULT_PRES_SETTINGS = {
  reactions: true, audienceSeesResults: false, showJoinBar: true, progressBar: true, showPresenter: false, presenterId: null,
  showParticipantCount: true,
};

/** Presentatorprofiel voor het welkomstscherm, of null als dat uit staat. */
export function getPresenter(pres) {
  if (!pres?.settings.showPresenter) return null;
  const pick = (id) => id && db.prepare('SELECT name, job_title, avatar FROM users WHERE id = ?').get(id);
  const u = pick(pres.settings.presenterId) || pick(pres.ownerId);
  return u ? { name: u.name, jobTitle: u.job_title || '', avatar: u.avatar || null } : null;
}
export const withPresenter = (pres) => pres && { ...pres, presenter: getPresenter(pres) };

/* ---------- Thema's ---------- */
export function listThemes() {
  const custom = db.prepare('SELECT id, owner_id, config FROM themes ORDER BY created_at').all()
    .map((r) => ({ ...parseJson(r.config, {}), id: r.id, ownerId: r.owner_id, builtin: false }));
  return [...BUILTIN_THEMES, ...custom];
}
export function getTheme(id) {
  const builtin = BUILTIN_THEMES.find((t) => t.id === id);
  if (builtin) return builtin;
  const row = db.prepare('SELECT id, config FROM themes WHERE id = ?').get(id);
  if (row) return { ...parseJson(row.config, {}), id: row.id, builtin: false };
  return BUILTIN_THEMES.find((t) => t.id === getSetting('defaultThemeId', DEFAULT_THEME_ID)) || BUILTIN_THEMES[0];
}

/* ---------- Presentaties ---------- */
const rowToPresentation = (r) => r && ({
  id: r.id,
  ownerId: r.owner_id,
  ownerName: r.owner_name,
  title: r.title,
  themeId: r.theme_id,
  language: r.language,
  settings: { ...DEFAULT_PRES_SETTINGS, ...parseJson(r.settings, {}) },
  joinCode: r.join_code,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  slideCount: r.slide_count,
  responseCount: r.response_count,
  participantCount: r.participant_count,
  pastSessions: r.past_sessions,
});

export function getPresentation(id) {
  return rowToPresentation(db.prepare('SELECT * FROM presentations WHERE id = ?').get(id));
}

export function listPresentations(user) {
  const where = user.role === 'admin' ? '' : 'WHERE p.owner_id = @uid';
  return db.prepare(`
    SELECT p.*, u.name AS owner_name,
      (SELECT COUNT(*) FROM slides s WHERE s.presentation_id = p.id) AS slide_count,
      (SELECT COUNT(*) FROM responses r JOIN slides s ON s.id = r.slide_id WHERE s.presentation_id = p.id) AS response_count,
      (SELECT COUNT(*) FROM participants pa WHERE pa.presentation_id = p.id AND pa.session_no = p.session_no) AS participant_count,
      (SELECT COUNT(*) FROM runs ru WHERE ru.presentation_id = p.id) AS past_sessions
    FROM presentations p JOIN users u ON u.id = p.owner_id ${where} ORDER BY p.updated_at DESC`)
    .all({ uid: user.id }).map(rowToPresentation);
}

export const canAccess = (user, pres) => Boolean(user && pres && (user.role === 'admin' || pres.ownerId === user.id));

export function uniqueJoinCode() {
  for (let i = 0; i < 50; i++) {
    const code = String(randomDigits(6));
    if (code[0] === '0') continue;
    if (!db.prepare('SELECT 1 FROM presentations WHERE join_code = ?').get(code)) return code;
  }
  throw new Error('Kon geen unieke code genereren');
}

export function createPresentation(user, title) {
  const id = randomId(12);
  const lang = defaultLanguage();
  const theme = getSetting('defaultThemeId', DEFAULT_THEME_ID);
  db.transaction(() => {
    db.prepare(`INSERT INTO presentations (id, owner_id, title, theme_id, language, settings, join_code, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, user.id, title, theme, lang, JSON.stringify(DEFAULT_PRES_SETTINGS), uniqueJoinCode(), now(), now());
    insertSlide(id, 'welcome', null, lang);
    insertSlide(id, 'multiple_choice', null, lang);
  })();
  return id;
}

export const touch = (pid) => db.prepare('UPDATE presentations SET updated_at = ? WHERE id = ?').run(now(), pid);

/* ---------- Slides ---------- */
const rowToSlide = (r) => r && ({ id: r.id, presentationId: r.presentation_id, position: r.position, type: r.type, data: parseJson(r.data, {}) });

export const getSlides = (pid) =>
  db.prepare('SELECT * FROM slides WHERE presentation_id = ? ORDER BY position').all(pid).map(rowToSlide);
export const getSlide = (id) => rowToSlide(db.prepare('SELECT * FROM slides WHERE id = ?').get(id));

export function insertSlide(pid, type, afterId, lang = 'en', data = null) {
  if (!SLIDE_TYPES.includes(type)) throw new Error('invalid_type');
  const slides = getSlides(pid);
  let index = slides.length;
  if (afterId) {
    const i = slides.findIndex((s) => s.id === afterId);
    if (i >= 0) index = i + 1;
  }
  const id = randomId(12);
  const payload = validateSlideData(type, data || defaultSlideData(type, lang));
  db.prepare('UPDATE slides SET position = position + 1 WHERE presentation_id = ? AND position >= ?').run(pid, index);
  db.prepare('INSERT INTO slides (id, presentation_id, position, type, data) VALUES (?, ?, ?, ?, ?)')
    .run(id, pid, index, type, JSON.stringify(payload));
  return id;
}

export function reorderSlides(pid, ids) {
  const existing = getSlides(pid).map((s) => s.id);
  if (ids.length !== existing.length || !ids.every((id) => existing.includes(id))) throw new Error('invalid_order');
  const stmt = db.prepare('UPDATE slides SET position = ? WHERE id = ? AND presentation_id = ?');
  db.transaction(() => ids.forEach((id, i) => stmt.run(i, id, pid)))();
}

export function deleteSlide(slide) {
  db.transaction(() => {
    db.prepare('DELETE FROM slides WHERE id = ?').run(slide.id);
    db.prepare('UPDATE slides SET position = position - 1 WHERE presentation_id = ? AND position > ?').run(slide.presentationId, slide.position);
  })();
}

export function duplicatePresentation(pres, user) {
  const id = randomId(12);
  db.transaction(() => {
    db.prepare(`INSERT INTO presentations (id, owner_id, title, theme_id, language, settings, join_code, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, user.id, `${pres.title} (kopie)`.slice(0, 200), pres.themeId, pres.language,
      JSON.stringify(pres.settings), uniqueJoinCode(), now(), now());
    for (const s of getSlides(pres.id)) {
      db.prepare('INSERT INTO slides (id, presentation_id, position, type, data) VALUES (?, ?, ?, ?, ?)')
        .run(randomId(12), id, s.position, s.type, JSON.stringify(s.data));
    }
  })();
  return id;
}

/* ---------- Antwoorden & resultaten ---------- */
export const normalizeWord = (w) => w.trim().replace(/\s+/g, ' ').toLocaleLowerCase('nl');

/** Valideert een antwoord van een deelnemer. Retourneert genormaliseerde waarde of gooit een fout. */
export function validateResponse(slide, value) {
  const d = slide.data;
  if (!value || typeof value !== 'object') throw new Error('invalid');
  switch (slide.type) {
    case 'multiple_choice': {
      const ids = new Set(d.options.map((o) => o.id));
      const choices = Array.isArray(value.choices) ? [...new Set(value.choices.filter((c) => typeof c === 'string' && ids.has(c)))] : [];
      const max = d.multiple ? d.maxChoices : 1;
      if (choices.length < 1 || choices.length > max) throw new Error('invalid');
      return { choices };
    }
    case 'wordcloud': {
      const words = Array.isArray(value.words) ? value.words : [];
      const clean = [...new Set(words.filter((w) => typeof w === 'string').map((w) => w.trim().replace(/\s+/g, ' ')).filter(Boolean))]
        .filter((w) => w.length <= d.maxLength);
      if (clean.length < 1 || clean.length > d.maxWords) throw new Error('invalid');
      return { words: clean };
    }
    case 'open': {
      const t = typeof value.text === 'string' ? value.text.trim().replace(/\u0000/g, '') : '';
      if (!t || t.length > d.maxLength) throw new Error('invalid');
      const askName = d.askName || 'off';
      const name = askName !== 'off' && typeof value.name === 'string' ? value.name.trim().replace(/\s+/g, ' ').slice(0, LIMITS.participantName) : '';
      if (askName === 'required' && !name) throw new Error('invalid');
      return name ? { text: t, name } : { text: t };
    }
    case 'scale': {
      const ratings = {};
      for (const s of d.statements) {
        const v = value.ratings?.[s.id];
        if (v === undefined || v === null) continue;
        if (!Number.isInteger(v) || v < d.min || v > d.max) throw new Error('invalid');
        ratings[s.id] = v;
      }
      if (!Object.keys(ratings).length) throw new Error('invalid');
      return { ratings };
    }
    default:
      throw new Error('not_a_question');
  }
}

/**
 * Aggregeert resultaten voor één slide.
 * includeAll=true geeft bij open vragen ook niet-goedgekeurde antwoorden (alleen voor de presentator).
 */
export function computeResults(slide, { includeAll = false } = {}) {
  if (!isQuestion(slide.type)) return null;
  const rows = db.prepare('SELECT id, value, status, created_at FROM responses WHERE slide_id = ? ORDER BY created_at').all(slide.id);
  const total = rows.length;
  const d = slide.data;
  switch (slide.type) {
    case 'multiple_choice': {
      const counts = Object.fromEntries(d.options.map((o) => [o.id, 0]));
      for (const r of rows) for (const c of parseJson(r.value, {}).choices || []) if (c in counts) counts[c]++;
      return { type: slide.type, total, counts };
    }
    case 'wordcloud': {
      const map = new Map();
      for (const r of rows) {
        for (const w of parseJson(r.value, {}).words || []) {
          const key = normalizeWord(w);
          const e = map.get(key) || { word: w, count: 0 };
          e.count++;
          map.set(key, e);
        }
      }
      const words = [...map.values()].sort((a, b) => b.count - a.count).slice(0, 120);
      return { type: slide.type, total, words };
    }
    case 'open': {
      const items = rows
        .filter((r) => includeAll || r.status === 'approved')
        .map((r) => {
          const v = parseJson(r.value, {});
          return { id: r.id, text: v.text || '', name: v.name || '', status: r.status, at: r.created_at };
        });
      return { type: slide.type, total, items, pending: rows.filter((r) => r.status === 'pending').length };
    }
    case 'scale': {
      const stats = {};
      for (const s of d.statements) stats[s.id] = { sum: 0, count: 0, dist: Array(d.max - d.min + 1).fill(0) };
      for (const r of rows) {
        const ratings = parseJson(r.value, {}).ratings || {};
        for (const [sid, v] of Object.entries(ratings)) {
          const st = stats[sid];
          if (!st || v < d.min || v > d.max) continue;
          st.sum += v; st.count++; st.dist[v - d.min]++;
        }
      }
      for (const st of Object.values(stats)) st.avg = st.count ? st.sum / st.count : null;
      return { type: slide.type, total, stats };
    }
  }
  return null;
}
