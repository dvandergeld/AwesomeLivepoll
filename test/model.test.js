import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'livepoll-test-'));
const { db, now } = await import('../server/db.js');
const M = await import('../server/model.js');
const { hashPassword } = await import('../server/auth.js');

const uid = db.prepare('INSERT INTO users (email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)')
  .run('t@example.com', 'Test', await hashPassword('x'.repeat(12)), 'admin', now()).lastInsertRowid;
const user = { id: uid, role: 'admin' };

test('nieuwe presentatie krijgt welkomst- en meerkeuzeslide en een 6-cijferige code', () => {
  const id = M.createPresentation(user, 'Test');
  const p = M.getPresentation(id);
  assert.match(p.joinCode, /^[1-9]\d{5}$/);
  assert.deepEqual(M.getSlides(id).map((s) => s.type), ['welcome', 'multiple_choice']);
});

test('slide-validatie weigert externe of script-URLs als afbeelding', () => {
  assert.throws(() => M.validateSlideData('content', { image: { url: 'javascript:alert(1)', layout: 'right' } }));
  assert.throws(() => M.validateSlideData('content', { image: { url: 'https://evil.example/x.png', layout: 'right' } }));
  assert.ok(M.validateSlideData('content', { image: { url: '/uploads/abc123.png', layout: 'right' } }));
});

test('meerkeuze-antwoorden worden gevalideerd en geteld', () => {
  const id = M.createPresentation(user, 'Poll');
  const slide = M.getSlides(id)[1];
  const [a, b] = slide.data.options;
  assert.throws(() => M.validateResponse(slide, { choices: ['onbekend'] }));
  assert.throws(() => M.validateResponse(slide, { choices: [a.id, b.id] }), 'enkelvoudig mag maar één keuze');
  const insert = db.prepare('INSERT INTO participants (presentation_id, token_hash, created_at) VALUES (?, ?, ?)');
  for (const [i, choice] of [a.id, a.id, b.id].entries()) {
    const pid = insert.run(id, `hash-${id}-${i}`, now()).lastInsertRowid;
    const value = M.validateResponse(slide, { choices: [choice] });
    db.prepare('INSERT INTO responses (slide_id, participant_id, value, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(slide.id, pid, JSON.stringify(value), now(), now());
  }
  const r = M.computeResults(slide);
  assert.equal(r.total, 3);
  assert.equal(r.counts[a.id], 2);
  assert.equal(r.counts[b.id], 1);
});

test('word cloud voegt varianten met hoofdletters samen', () => {
  const id = M.createPresentation(user, 'Wolk');
  const sid = M.insertSlide(id, 'wordcloud', null);
  const slide = M.getSlide(sid);
  const insert = db.prepare('INSERT INTO participants (presentation_id, token_hash, created_at) VALUES (?, ?, ?)');
  ['Koffie', 'koffie', ' KOFFIE ', 'thee'].forEach((w, i) => {
    const pid = insert.run(id, `wc-${i}`, now()).lastInsertRowid;
    db.prepare('INSERT INTO responses (slide_id, participant_id, value, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(sid, pid, JSON.stringify(M.validateResponse(slide, { words: [w] })), now(), now());
  });
  const r = M.computeResults(slide);
  assert.equal(r.words[0].count, 3);
  assert.equal(r.words.length, 2);
  assert.throws(() => M.validateResponse(slide, { words: ['x'.repeat(100)] }));
});

test('open antwoorden: alleen goedgekeurde zijn publiek zichtbaar', () => {
  const id = M.createPresentation(user, 'Open');
  const sid = M.insertSlide(id, 'open', null);
  const pid = db.prepare('INSERT INTO participants (presentation_id, token_hash, created_at) VALUES (?, ?, ?)').run(id, 'open-1', now()).lastInsertRowid;
  db.prepare("INSERT INTO responses (slide_id, participant_id, value, status, created_at, updated_at) VALUES (?, ?, ?, 'pending', ?, ?)")
    .run(sid, pid, JSON.stringify({ text: 'Hallo' }), now(), now());
  const slide = M.getSlide(sid);
  assert.equal(M.computeResults(slide).items.length, 0);
  assert.equal(M.computeResults(slide, { includeAll: true }).items.length, 1);
});

test('slides herordenen accepteert alleen exact dezelfde set', () => {
  const id = M.createPresentation(user, 'Volgorde');
  const ids = M.getSlides(id).map((s) => s.id);
  assert.throws(() => M.reorderSlides(id, [ids[0]]));
  M.reorderSlides(id, [...ids].reverse());
  assert.deepEqual(M.getSlides(id).map((s) => s.id), [...ids].reverse());
});

test('open vraag: naam volgens instelling (uit / optioneel / verplicht)', () => {
  const id = M.createPresentation(user, 'Namen');
  const sid = M.insertSlide(id, 'open', null);
  const slide = M.getSlide(sid);
  assert.deepEqual(M.validateResponse(slide, { text: 'Hoi', name: 'Sanne' }), { text: 'Hoi' }, 'uit: naam wordt genegeerd');
  slide.data.askName = 'optional';
  assert.deepEqual(M.validateResponse(slide, { text: 'Hoi', name: '  Sanne   de  Vries ' }), { text: 'Hoi', name: 'Sanne de Vries' });
  assert.deepEqual(M.validateResponse(slide, { text: 'Hoi' }), { text: 'Hoi' });
  slide.data.askName = 'required';
  assert.throws(() => M.validateResponse(slide, { text: 'Hoi', name: '  ' }));
  assert.equal(M.validateResponse(slide, { text: 'Hoi', name: 'x'.repeat(80) }).name.length, 40);
});

test('presentator op welkomstscherm: alleen als ingeschakeld, valt terug op eigenaar', () => {
  db.prepare("UPDATE users SET job_title = 'CEO', avatar = '/uploads/abc.png' WHERE id = ?").run(uid);
  const pres = M.getPresentation(M.createPresentation(user, 'Welkom'));
  assert.equal(M.getPresenter(pres), null);
  pres.settings.showPresenter = true;
  assert.deepEqual(M.getPresenter(pres), { name: 'Test', jobTitle: 'CEO', avatar: '/uploads/abc.png' });
});

test('sessies: archiveren bewaart resultaten, telt opnieuw en verbonden deelnemers gaan mee', async () => {
  const S = await import('../server/sessions.js');
  const id = M.createPresentation(user, 'Tour');
  const slide = M.getSlides(id).find((s) => s.type === 'multiple_choice');
  const addP = (tok) => db.prepare('INSERT INTO participants (presentation_id, token_hash, created_at, joined_at) VALUES (?, ?, ?, ?)').run(id, tok, now(), now()).lastInsertRowid;
  const answer = (pid, opt) => db.prepare('INSERT INTO responses (slide_id, participant_id, value, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(slide.id, pid, JSON.stringify({ choices: [opt] }), 'approved', now(), now());
  const a = addP('a'), b = addP('b');
  answer(a, slide.data.options[0].id); answer(b, slide.data.options[1].id);
  assert.equal(S.currentSession(id).participants, 2);
  assert.equal(S.currentSession(id).responses, 2);

  const runId = S.archiveSession(id, 'Amsterdam', [a]);
  assert.ok(runId);
  const cur = S.currentSession(id);
  assert.equal(cur.responses, 0);
  assert.equal(cur.participants, 1, 'alleen de verbonden deelnemer gaat mee');
  assert.equal(cur.number, 2);

  const past = S.getSession(id, runId);
  assert.equal(past.session.name, 'Amsterdam');
  assert.equal(past.session.participants, 2);
  assert.equal(past.results[slide.id].total, 2);
  // Momentopname blijft intact als de slide later wordt aangepast of verwijderd.
  M.deleteSlide(slide);
  assert.equal(S.getSession(id, runId).slides.length, 2);
  const csv = S.csvRows(S.getSession(id, runId));
  assert.equal(csv.length, 2);
  assert.match(csv[0], /"1 – Amsterdam"/);
  assert.match(csv[0], /"P1"/);

  // Lege sessie wordt niet gearchiveerd, wel gereset.
  assert.equal(S.archiveSession(id, '', []), null);
  assert.equal(S.listSessions(id).past.length, 1);
  assert.ok(S.renameSession(id, runId, 'Utrecht'));
  assert.ok(S.deleteSession(id, runId));
  assert.equal(S.listSessions(id).past.length, 0);
});
