// Beveiligingstest tegen een echte server: start de app met een tijdelijke database en probeert aanvallen.
// Gebruik: npm run test:security
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';
import Database from 'better-sqlite3';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'alp-sec-'));
const PORT = 3900 + Math.floor(Math.random() * 90);
if (!fs.existsSync(path.join(ROOT, 'dist/index.html'))) { console.error('Run "npm run build" first.'); process.exit(1); }
const server = spawn(process.execPath, ['server/index.js'], {
  cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'],
  env: { ...process.env, DATA_DIR: DATA, PORT: String(PORT), ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'supergeheim123', PUBLIC_URL: '' },
});
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => { if (String(d).includes('poort')) resolve(); });
  server.on('exit', () => reject(new Error('server stopped')));
  setTimeout(() => reject(new Error('server did not start')), 15000);
});
const stop = (code) => { server.kill(); fs.rmSync(DATA, { recursive: true, force: true }); process.exit(code); };

const B = `http://localhost:${PORT}`;
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); };
const H = { 'X-LivePoll': '1', 'Content-Type': 'application/json' };
const cookieOf = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
async function login(email, password) {
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: H, body: JSON.stringify({ email, password }) });
  return { r, cookie: cookieOf(r), raw: r.headers.getSetCookie().join('\n') };
}
const req = (path, { cookie, method = 'GET', body, headers = H } = {}) =>
  fetch(B + path, { method, headers: { ...headers, ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : (typeof body === 'string' || body instanceof FormData ? body : JSON.stringify(body)) });
const sock = (auth, cookie, origin = B) => new Promise((resolve) => {
  const s = io(B, { auth, transports: ['websocket'], extraHeaders: { ...(cookie ? { cookie } : {}), origin }, reconnection: false, forceNew: true });
  const t = setTimeout(() => resolve({ s, err: 'timeout' }), 3000);
  s.on('connect', () => { clearTimeout(t); resolve({ s, err: null }); });
  s.on('connect_error', (e) => { clearTimeout(t); resolve({ s, err: e.message }); });
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Eerste login met een tijdelijk wachtwoord: alles behalve wachtwoord wijzigen is geblokkeerd.
async function firstLogin(email, temp, next) {
  const l = await login(email, temp);
  const me = await (await req('/api/auth/me', { cookie: l.cookie })).json();
  const blocked = (await req('/api/presentations', { cookie: l.cookie })).status === 403;
  const same = (await req('/api/me/password', { cookie: l.cookie, method: 'POST', body: { current: temp, next: temp } })).status === 400;
  const r = await req('/api/me/password', { cookie: l.cookie, method: 'POST', body: { current: temp, next } });
  const cookie = cookieOf(r);
  const open = (await req('/api/presentations', { cookie })).status === 200;
  const oldDead = (await req('/api/auth/me', { cookie: l.cookie }).then((x) => x.json())).user === null;
  return { r: l.r, raw: l.raw, cookie, enforced: me.user?.mustChangePassword === true && blocked && same && r.status === 200 && open && oldDead };
}

// --- Headers ---
{
  const r = await fetch(B + '/login');
  const h = Object.fromEntries(r.headers);
  check('CSP met frame-ancestors none en geen unsafe-inline scripts', /frame-ancestors 'none'/.test(h['content-security-policy']) && /script-src 'self'(;|$)/.test(h['content-security-policy']));
  check('X-Content-Type-Options: nosniff', h['x-content-type-options'] === 'nosniff');
  check('Referrer-Policy same-origin', h['referrer-policy'] === 'same-origin');
  check('Permissions-Policy aanwezig', Boolean(h['permissions-policy']));
  check('Geen X-Powered-By', !h['x-powered-by']);
  check('X-Frame-Options aanwezig', Boolean(h['x-frame-options']));
}

// --- Authenticatie ---
check('API zonder login geeft 401', (await req('/api/presentations')).status === 401);
check('Gebruikerslijst zonder login geeft 401', (await req('/api/users')).status === 401);
check('Setup is dicht zodra er gebruikers zijn', (await req('/api/setup', { method: 'POST', body: { token: 'x', name: 'x', email: 'x@x.nl', password: 'xxxxxxxxxxxx' } })).status === 409);
const admin = await firstLogin('admin@example.com', 'supergeheim123', 'nieuwBeheer123');
check('Inloggen beheerder', admin.r.status === 200);
check('Wachtwoord uit .env moet bij eerste login gewijzigd worden', admin.enforced);
check('Sessiecookie HttpOnly en SameSite=Lax', /HttpOnly/i.test(admin.raw) && /SameSite=Lax/i.test(admin.raw));
check('Fout wachtwoord geeft 401 zonder te verraden of e-mail bestaat',
  (await login('admin@example.com', 'fout')).r.status === 401 && (await login('bestaatniet@example.com', 'fout')).r.status === 401);

// --- CSRF ---
check('POST zonder X-LivePoll header geweigerd (CSRF)', (await req('/api/presentations', { cookie: admin.cookie, method: 'POST', body: { title: 'x' }, headers: { 'Content-Type': 'application/json' } })).status === 403);
check('POST met vreemde Origin geweigerd (CSRF)', (await req('/api/presentations', { cookie: admin.cookie, method: 'POST', body: { title: 'x' }, headers: { ...H, Origin: 'https://evil.example' } })).status === 403);
check('Body groter dan 200 kB geweigerd', (await req('/api/presentations', { cookie: admin.cookie, method: 'POST', body: JSON.stringify({ title: 'x'.repeat(300_000) }) })).status === 413);

// --- Twee presentatoren, autorisatie (IDOR) ---
await req('/api/users', { cookie: admin.cookie, method: 'POST', body: { email: 'b@example.com', name: 'B', role: 'presenter', password: 'wachtwoordB123' } });
await req('/api/users', { cookie: admin.cookie, method: 'POST', body: { email: 'c@example.com', name: 'C', role: 'presenter', password: 'wachtwoordC123' } });
const tmpB = await login('b@example.com', 'wachtwoordB123');
const { s: sTmp, err: eTmp } = await sock({ role: 'presenter', pid: 'x' }, tmpB.cookie);
sTmp.close();
check('Tijdelijk wachtwoord: geen presentator-socket', Boolean(eTmp));
const pb = await firstLogin('b@example.com', 'wachtwoordB123', 'eigenWachtwoordB1');
const pc = await firstLogin('c@example.com', 'wachtwoordC123', 'eigenWachtwoordC1');
check('Nieuwe gebruiker moet tijdelijk wachtwoord wijzigen', pb.enforced && pc.enforced);
const { id: pidC } = await (await req('/api/presentations', { cookie: pc.cookie, method: 'POST', body: { title: 'Van C' } })).json();
const presC = await (await req(`/api/presentations/${pidC}`, { cookie: pc.cookie })).json();
const slideC = presC.slides[1];
const idor = [
  ['GET', `/api/presentations/${pidC}`], ['PATCH', `/api/presentations/${pidC}`, { title: 'hack' }], ['DELETE', `/api/presentations/${pidC}`],
  ['POST', `/api/presentations/${pidC}/duplicate`], ['POST', `/api/presentations/${pidC}/code`], ['GET', `/api/presentations/${pidC}/results`],
  ['DELETE', `/api/presentations/${pidC}/results`], ['GET', `/api/presentations/${pidC}/export.csv`], ['GET', `/api/presentations/${pidC}/sessions`],
  ['POST', `/api/presentations/${pidC}/sessions`, {}], ['GET', `/api/presentations/${pidC}/sessions/current`], ['GET', `/api/presentations/${pidC}/sessions/current/export.csv`],
  ['POST', `/api/presentations/${pidC}/slides`, { type: 'open' }], ['PUT', `/api/slides/${slideC.id}`, { data: slideC.data }], ['DELETE', `/api/slides/${slideC.id}`],
  ['POST', `/api/slides/${slideC.id}/duplicate`],
];
let idorOk = true;
for (const [method, path, body] of idor) {
  const s = (await req(path, { cookie: pb.cookie, method, body })).status;
  if (s !== 404) { idorOk = false; console.log('   lek:', method, path, s); }
}
check(`Presentator B kan niets van presentator C lezen of wijzigen (${idor.length} endpoints)`, idorOk);
check('Presentatie van C is ongewijzigd', (await (await req(`/api/presentations/${pidC}`, { cookie: pc.cookie })).json()).presentation.title === 'Van C');
let adminOnly = true;
for (const [method, path, body] of [['GET', '/api/users'], ['POST', '/api/users', { email: 'x@x.nl', name: 'x', role: 'admin', password: 'xxxxxxxxxxxx' }], ['PATCH', '/api/users/1', { role: 'presenter' }], ['DELETE', '/api/users/1'], ['PATCH', '/api/settings', { appName: 'hack' }],
  ['GET', '/api/admin/stats'], ['GET', '/api/admin/status'], ['GET', '/api/admin/loadtests'], ['POST', '/api/admin/loadtests', { passed: true }], ['DELETE', '/api/admin/loadtests/1']]) {
  const s = (await req(path, { cookie: pb.cookie, method, body })).status;
  if (s !== 403) { adminOnly = false; console.log('   lek:', method, path, s); }
}
check('Presentator kan geen beheerdersfuncties gebruiken', adminOnly);
// Loadtest-resultaten worden aan alle beheerders getoond: alleen bekende velden, geen HTML of extra velden.
{
  await req('/api/admin/loadtests', { cookie: admin.cookie, method: 'POST', body: {
    participantsJoined: '<img src=x onerror=alert(1)>', passed: 'yes', evil: 'x'.repeat(10000),
    latencies: { ['<b>x</b>\u0000' + 'y'.repeat(200)]: { p50: 'NaN', p95: -5, p99: 1e12 } },
  } });
  const lt = (await (await req('/api/admin/loadtests', { cookie: admin.cookie })).json()).loadtests[0];
  const key = Object.keys(lt.latencies)[0];
  check('Loadtest-resultaat wordt opgeschoond', lt.participantsJoined === null && lt.passed === false && !('evil' in lt) && key.length <= 80 && !key.includes('\u0000')
    && lt.latencies[key].p50 === null && lt.latencies[key].p95 === 0 && lt.latencies[key].p99 === 1e9);
}
await req('/api/me', { cookie: pb.cookie, method: 'PATCH', body: { role: 'admin', name: 'B' } });
check('Mass assignment: rol via /me aanpassen werkt niet', (await (await req('/api/auth/me', { cookie: pb.cookie })).json()).user.role === 'presenter');
check('SQL-injectie in id geeft gewoon 404', (await req(`/api/presentations/${encodeURIComponent("x' OR '1'='1")}`, { cookie: pb.cookie })).status === 404);
const themeC = await (await req('/api/themes', { cookie: pc.cookie, method: 'POST', body: { name: 'C', font: 'inter', bg: '#ffffff', bg2: '#ffffff', text: '#000000', accent: '#ff0000', chart: ['#111111', '#222222', '#333333'] } })).json();
check('Thema van een ander niet aan te passen', (await req(`/api/themes/${themeC.theme?.id}`, { cookie: pb.cookie, method: 'DELETE' })).status === 403);
check('Thema met CSS-injectie in kleur geweigerd', (await req('/api/themes', { cookie: pb.cookie, method: 'POST', body: { name: 'x', font: 'inter', bg: 'red;background:url(//evil)', bg2: '#ffffff', text: '#000000', accent: '#ff0000', chart: ['#111111', '#222222', '#333333'] } })).status === 400);
check('Afbeelding-URL buiten /uploads geweigerd', (await req(`/api/slides/${slideC.id}`, { cookie: pc.cookie, method: 'PUT', body: { data: { ...slideC.data, image: { url: 'https://evil.example/x.png', layout: 'right' } } } })).status === 400);

// --- Uploads ---
const up = async (bytes, name) => { const fd = new FormData(); fd.append('file', new Blob([bytes]), name); return req('/api/uploads', { cookie: pb.cookie, method: 'POST', body: fd, headers: { 'X-LivePoll': '1' } }); };
check('HTML vermomd als .png geweigerd', (await up(Buffer.from('<html><script>alert(1)</script></html>'), 'x.png')).status === 400);
check('SVG (kan scripts bevatten) geweigerd', (await up(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), 'x.svg')).status === 400);
const poly = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('<html><script>alert(1)</script></html>')]);
const pu = await (await up(poly, 'x.html')).json();
const pr = await fetch(B + pu.url);
check('Upload krijgt willekeurige naam en type op basis van inhoud', /^\/uploads\/[a-z0-9]{20}\.png$/.test(pu.url) && pr.headers.get('content-type') === 'image/png');
check('Uploads geserveerd met sandbox-CSP en nosniff', /sandbox/.test(pr.headers.get('content-security-policy')) && pr.headers.get('x-content-type-options') === 'nosniff');
check('Upload te groot geweigerd', (await up(Buffer.alloc(9 * 1024 * 1024, 0xff), 'big.jpg')).status === 400);
{
  let safe = true;
  for (const u of ['/uploads/../livepoll.db', '/uploads/%2e%2e/livepoll.db', '/uploads/..%2flivepoll.db', '/uploads/%2e%2e%2flivepoll.db', '/livepoll.db', '/uploads/nope.png']) {
    const body = Buffer.from(await (await fetch(B + u)).arrayBuffer());
    if (body.subarray(0, 15).toString() === 'SQLite format 3') { safe = false; console.log('   lek:', u); }
  }
  check('Path traversal naar database niet mogelijk', safe && (await fetch(B + '/uploads/nope.png')).status === 404);
}
check('Uploaden zonder login geweigerd', (await (async () => { const fd = new FormData(); fd.append('file', new Blob([poly]), 'x.png'); return fetch(B + '/api/uploads', { method: 'POST', body: fd, headers: { 'X-LivePoll': '1' } }); })()).status === 401);

// --- Realtime ---
const { err: e1, s: s1 } = await sock({ role: 'presenter', presentationId: pidC }, pb.cookie);
check('Presentator-socket voor andermans presentatie geweigerd', e1 === 'unauthorized'); s1.close();
const { err: e2, s: s2 } = await sock({ role: 'presenter', presentationId: pidC }, pc.cookie, 'https://evil.example');
check('Socket vanaf vreemde Origin geweigerd (cross-site websocket hijacking)', Boolean(e2)); s2.close();
const { err: e3, s: s3 } = await sock({ role: 'audience', presentationId: pidC }, '');
check('Deelnemer-socket zonder deelnamecookie geweigerd', e3 === 'unauthorized'); s3.close();

// Deelnemer meedoen en antwoorden
const join = await req('/api/join', { method: 'POST', body: { code: presC.presentation.joinCode } });
const aud = cookieOf(join);
check('Deelnamecookie HttpOnly', /HttpOnly/i.test(join.headers.getSetCookie().join('')));
const presenter = (await sock({ role: 'presenter', presentationId: pidC, display: true }, pc.cookie)).s;
await wait(300);
presenter.emit('goto', { slideId: slideC.id });
await wait(300);
const { s: a } = await sock({ role: 'audience', presentationId: pidC }, aud);
const ans = (value) => new Promise((r) => a.timeout(3000).emit('answer', { slideId: slideC.id, value }, (e, res) => r(e ? { error: 'timeout' } : res)));
check('Ongeldig antwoord (niet-bestaande optie) geweigerd', (await ans({ choices: ['bestaatniet'] })).error === 'invalid');
check('Geldig antwoord geaccepteerd', (await ans({ choices: [slideC.data.options[0].id] })).ok === true);
check('Twee keer stemmen niet mogelijk', (await ans({ choices: [slideC.data.options[1].id] })).error === 'already_answered');
// Deelnemer probeert presentatoracties
a.emit('goto', { slideId: presC.slides[0].id }); a.emit('results:resetSlide'); a.emit('voting:set', { open: false });
await wait(400);
const stC = await (await req(`/api/presentations/${pidC}/sessions/current`, { cookie: pc.cookie })).json();
check('Deelnemer kan geen presentatoracties uitvoeren', stC.session.responses === 1);
// Flood met extra sockets van dezelfde deelnemer
const extra = await Promise.all([1, 2, 3].map(() => sock({ role: 'audience', presentationId: pidC }, aud)));
let sent = 0; const got = [];
presenter.on('reaction', () => got.push(1));
for (const { s } of [{ s: a }, ...extra]) for (let i = 0; i < 10; i++) { s.emit('react', { emoji: '👍' }); sent++; }
await wait(600);
check(`Reacties per deelnemer begrensd, ook over meerdere verbindingen (${got.length}/${sent} doorgelaten)`, got.length <= 4);
// Stemming dicht
presenter.emit('voting:set', { open: false }); await wait(300);
check('Antwoorden na sluiten van de stemming geweigerd', ['closed', 'already_answered'].includes((await ans({ choices: [slideC.data.options[0].id] })).error));

// Sessie ingetrokken -> presentator-socket verbreekt
const kicked = new Promise((r) => { presenter.on('auth:expired', () => r(true)); setTimeout(() => r(false), 3000); });
await req('/api/users/' + (await (await req('/api/users', { cookie: admin.cookie })).json()).users.find((u) => u.email === 'c@example.com').id, { cookie: admin.cookie, method: 'PATCH', body: { password: 'nieuwWachtwoordC1' } });
presenter.emit('next');
check('Na wachtwoordreset wordt de open presentatorverbinding verbroken', await kicked);
check('Oude sessiecookie werkt niet meer na wachtwoordreset', (await req('/api/presentations', { cookie: pc.cookie })).status === 401);
{
  const l = await login('c@example.com', 'nieuwWachtwoordC1');
  check('Na reset door beheerder is het nieuwe wachtwoord tijdelijk', (await req('/api/presentations', { cookie: l.cookie })).status === 403);
}
for (const { s } of extra) s.close(); a.close(); presenter.close();

// --- Robuustheid: presentatie verwijderen vlak nadat het presentatiescherm sloot (crashte eerder de server) ---
{
  const { id: pidX } = await (await req('/api/presentations', { cookie: pb.cookie, method: 'POST', body: { title: 'Weg' } })).json();
  const { s: disp } = await sock({ role: 'presenter', presentationId: pidX, display: true }, pb.cookie);
  await wait(300);
  disp.close();
  await wait(200);
  await req(`/api/presentations/${pidX}`, { cookie: pb.cookie, method: 'DELETE' });
  await wait(9000);
  check('Server blijft draaien na verwijderen van een net gesloten presentatie', (await req('/healthz').catch(() => ({ status: 0 }))).status === 200);
}

// --- Opslag ---
{
  const db = new Database(path.join(DATA, 'livepoll.db'), { readonly: true });
  const rawToken = admin.cookie.split('=')[1];
  const hashes = db.prepare('SELECT token_hash FROM sessions').all().map((r) => r.token_hash);
  const pw = db.prepare('SELECT password_hash FROM users').all().map((r) => r.password_hash);
  check('Sessietokens alleen gehasht opgeslagen', !hashes.includes(rawToken) && hashes.every((h) => /^[a-f0-9]{64}$/.test(h)));
  check('Wachtwoorden met bcrypt (cost 12) opgeslagen', pw.every((h) => /^\$2[aby]\$12\$/.test(h)));
  db.close();
}

// --- Brute force (als laatste, blokkeert dit IP) ---
let codes = 0;
for (let i = 0; i < 70; i++) { const s = (await req('/api/join', { method: 'POST', body: { code: String(100000 + i) } })).status; if (s === 429) { codes = i; break; } }
check(`Raden van deelnamecodes begrensd (geblokkeerd na ${codes} pogingen)`, codes > 0 && codes <= 60);
let logins = 0;
for (let i = 0; i < 15; i++) { const s = (await login('admin@example.com', 'fout' + i)).r.status; if (s === 429) { logins = i; break; } }
check(`Wachtwoord raden begrensd (geblokkeerd na ${logins} pogingen)`, logins > 0 && logins <= 10);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} geslaagd`);
stop(failed.length ? 1 : 0);
