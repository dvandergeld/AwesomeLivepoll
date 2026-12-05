/**
 * Sessies: elke keer dat een presentatie gegeven wordt.
 * De lopende sessie leeft in de tabellen participants/responses. Bij "nieuwe sessie" wordt een
 * momentopname (slides, resultaten en losse antwoorden) bewaard in runs en begint de teller opnieuw.
 */
import { db, now, parseJson } from './db.js';
import * as M from './model.js';
import { isQuestion } from '../shared/slides.js';

const sessionNo = (pid) => db.prepare('SELECT session_no FROM presentations WHERE id = ?').get(pid)?.session_no ?? 1;

/** Zet een (terugkerende) deelnemer in de lopende sessie. */
export function touchParticipant(pid, participantId) {
  db.prepare('UPDATE participants SET session_no = ?, joined_at = ? WHERE id = ? AND session_no != ?')
    .run(sessionNo(pid), now(), participantId, sessionNo(pid));
}

export const joinedCount = (pid) =>
  db.prepare('SELECT COUNT(*) AS n FROM participants WHERE presentation_id = ? AND session_no = ?').get(pid, sessionNo(pid)).n;

const nextNumber = (pid) => db.prepare('SELECT COALESCE(MAX(number), 0) + 1 AS n FROM runs WHERE presentation_id = ?').get(pid).n;

/** Kerngegevens van de lopende sessie. */
export function currentSession(pid) {
  const no = sessionNo(pid);
  const p = db.prepare(`SELECT COUNT(*) AS n, MIN(COALESCE(joined_at, created_at)) AS first
    FROM participants WHERE presentation_id = ? AND session_no = ?`).get(pid, no);
  const r = db.prepare(`SELECT COUNT(*) AS n, MIN(r.created_at) AS first, MAX(r.updated_at) AS last
    FROM responses r JOIN slides s ON s.id = r.slide_id WHERE s.presentation_id = ?`).get(pid);
  const startedAt = [p.first, r.first].filter(Boolean).sort((a, b) => a - b)[0] ?? null;
  return {
    id: 'current', current: true, number: nextNumber(pid), name: '',
    startedAt, endedAt: null, lastActivityAt: r.last ?? p.first ?? null,
    participants: p.n, responses: r.n,
  };
}

const rowToRun = (r) => ({
  id: r.id, current: false, number: r.number, name: r.name, startedAt: r.started_at, endedAt: r.ended_at,
  participants: r.participant_count, responses: r.response_count,
});

export function listSessions(pid) {
  const past = db.prepare('SELECT id, number, name, started_at, ended_at, participant_count, response_count FROM runs WHERE presentation_id = ? ORDER BY number DESC')
    .all(pid).map(rowToRun);
  return { current: currentSession(pid), past };
}

/** Losse antwoorden van de lopende sessie, met per sessie genummerde (anonieme) deelnemers. */
function currentResponseRows(pid) {
  const rows = db.prepare(`SELECT r.slide_id, r.participant_id, r.value, r.status, r.created_at FROM responses r
    JOIN slides s ON s.id = r.slide_id WHERE s.presentation_id = ? ORDER BY r.created_at`).all(pid);
  const nums = new Map();
  return rows.map((r) => {
    if (!nums.has(r.participant_id)) nums.set(r.participant_id, nums.size + 1);
    return { slideId: r.slide_id, participant: nums.get(r.participant_id), value: parseJson(r.value, {}), status: r.status, at: r.created_at };
  });
}

function currentResults(slides) {
  return Object.fromEntries(slides.filter((s) => isQuestion(s.type)).map((s) => [s.id, M.computeResults(s, { includeAll: true })]));
}

/** Volledige gegevens van één sessie: 'current' of het id van een gearchiveerde sessie. */
export function getSession(pid, sid) {
  if (sid === 'current') {
    const slides = M.getSlides(pid);
    return { session: currentSession(pid), slides, results: currentResults(slides), responses: currentResponseRows(pid) };
  }
  const row = db.prepare('SELECT * FROM runs WHERE id = ? AND presentation_id = ?').get(Number(sid), pid);
  if (!row) return null;
  const snap = parseJson(row.snapshot, {});
  return { session: rowToRun(row), slides: snap.slides || [], results: snap.results || {}, responses: snap.responses || [] };
}

/**
 * Leegt de lopende sessie en begint een nieuwe. Deelnemers die nu verbonden zijn (keepIds)
 * gaan meteen mee naar de nieuwe sessie, zodat hun telefoon gewoon blijft werken.
 */
function resetCurrent(pid, keepIds) {
  db.prepare('DELETE FROM responses WHERE slide_id IN (SELECT id FROM slides WHERE presentation_id = ?)').run(pid);
  db.prepare('UPDATE presentations SET session_no = session_no + 1 WHERE id = ?').run(pid);
  const no = sessionNo(pid);
  const upd = db.prepare('UPDATE participants SET session_no = ?, joined_at = ? WHERE id = ? AND presentation_id = ?');
  for (const id of keepIds) upd.run(no, now(), id, pid);
}

/** Archiveert de lopende sessie (als er iets in zit) en start een nieuwe. Geeft het id van het archief terug. */
export const archiveSession = db.transaction((pid, name, keepIds = []) => {
  const cur = currentSession(pid);
  let runId = null;
  if (cur.responses > 0) {
    const slides = M.getSlides(pid);
    const snapshot = { slides, results: currentResults(slides), responses: currentResponseRows(pid) };
    runId = db.prepare(`INSERT INTO runs (presentation_id, number, name, started_at, ended_at, participant_count, response_count, snapshot)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(pid, cur.number, name || '', cur.startedAt ?? now(), cur.lastActivityAt ?? now(), cur.participants, cur.responses, JSON.stringify(snapshot))
      .lastInsertRowid;
  }
  resetCurrent(pid, keepIds);
  return runId;
});

/** Wist de lopende sessie zonder te archiveren (bijvoorbeeld na een generale repetitie). */
export const clearCurrent = db.transaction((pid, keepIds = []) => resetCurrent(pid, keepIds));

export const renameSession = (pid, id, name) =>
  db.prepare('UPDATE runs SET name = ? WHERE id = ? AND presentation_id = ?').run(name, id, pid).changes > 0;

export const deleteSession = (pid, id) =>
  db.prepare('DELETE FROM runs WHERE id = ? AND presentation_id = ?').run(id, pid).changes > 0;

/* ---------- CSV ---------- */
function answerText(slide, v) {
  const d = slide.data;
  if (slide.type === 'multiple_choice') return (v.choices || []).map((c) => d.options.find((o) => o.id === c)?.label || c).join(' | ');
  if (slide.type === 'wordcloud') return (v.words || []).join(' | ');
  if (slide.type === 'open') return v.text || '';
  if (slide.type === 'scale') return d.statements.map((st) => `${st.label}: ${v.ratings?.[st.id] ?? '-'}`).join(' | ');
  return '';
}

const esc = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // CSV-injectie in spreadsheets voorkomen
  return `"${s.replace(/"/g, '""')}"`;
};

export const CSV_HEADER = ['session', 'session_date', 'slide', 'type', 'question', 'participant', 'name', 'answer', 'status', 'time'];

export function sessionLabel(s) {
  return s.name ? `${s.number} – ${s.name}` : String(s.number);
}

/** CSV-regels (zonder kop) voor één sessie zoals getSession die teruggeeft. */
export function csvRows({ session, slides, responses }) {
  const byId = new Map(slides.map((s, i) => [s.id, { slide: s, index: i + 1 }]));
  const date = session.startedAt ? new Date(session.startedAt).toISOString().slice(0, 10) : '';
  const sorted = [...responses].sort((a, b) => (byId.get(a.slideId)?.index ?? 0) - (byId.get(b.slideId)?.index ?? 0) || a.at - b.at);
  const lines = [];
  for (const r of sorted) {
    const e = byId.get(r.slideId);
    if (!e) continue;
    lines.push([sessionLabel(session), date, e.index, e.slide.type, e.slide.data.title, `P${r.participant}`, r.value?.name || '',
      answerText(e.slide, r.value || {}), r.status, new Date(r.at).toISOString()].map(esc).join(','));
  }
  return lines;
}

export const csvDocument = (rows) => '﻿' + [CSV_HEADER.map(esc).join(','), ...rows].join('\r\n');
